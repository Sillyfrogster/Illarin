package staff

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	lettersEvery = 5 * time.Second
	backEvery    = time.Minute
	letterLease  = time.Minute
	letterTries  = 10

	openRequest = "Open request"
	weGotWrong  = "If we got it wrong, write to team@illarin.com."
)

type letter struct{ subject, line, action, note string }

func onTime(at time.Time) string { return at.UTC().Format("Monday, January 2 at 3:04 PM (UTC)") }
func onDay(at time.Time) string  { return at.UTC().Format("January 2") }

func receivedLetter(number int, due time.Time) letter {
	return letter{
		fmt.Sprintf("We have your request %d", number),
		"We'll act on it by " + onTime(due) + ". This link shows where it stands.",
		openRequest, "If you didn't send this, open it and take the request back.",
	}
}

func askedLetter(number int, note string) letter {
	return letter{
		fmt.Sprintf("We need more for request %d", number),
		note + " Our 48 hours start when you answer.", "Answer", "",
	}
}

func takenDownLetter(one StaffRequest, down []Place) letter {
	some := len(down) < len(one.Places)
	if one.About == RequestAboutPicture {
		line := "It's gone from Illarin. We didn't tell the person who uploaded it who sent the request."
		if some {
			line = "We took some of it down. We didn't tell the person who uploaded it who sent the request."
		}
		return letter{fmt.Sprintf("Request %d is settled", one.Number), line, openRequest, ""}
	}
	line := "Nobody can open it on Illarin anymore. Its creator can dispute your claim, and we'd write to you if they do."
	if len(down) > 1 {
		line = "Nobody can open them on Illarin anymore. Their creators can dispute your claim, and we'd write to you if they do."
	}
	if some {
		line += " We left the rest up."
	}
	return letter{"We took down " + nameOfAll(down), line, openRequest, ""}
}

func refusedLetter(one StaffRequest, note string) letter {
	subject := "We didn't take down " + nameOfAll(one.Places)
	if one.About == RequestAboutPicture {
		subject = fmt.Sprintf("Request %d is settled", one.Number)
		note = "We didn't take it down. " + note
	}
	return letter{subject, note, openRequest, weGotWrong}
}

func disputedLetter(name string, back time.Time) letter {
	return letter{
		name + "'s creator disputes your claim",
		"It comes back on " + onDay(back) + " unless you show us before then that you've gone to court. " +
			"The link has their name, address and phone number.",
		"Read the dispute", "",
	}
}

func backLetter(name string) letter {
	return letter{
		name + " is back on Illarin",
		"Its creator disputed your claim, and nobody showed us a court case within 14 days.", openRequest, "",
	}
}

func courtLetter(place Place) letter {
	return letter{
		nameOfPlace(place) + " stays down",
		"We've seen that you've gone to court. It stays down until that's decided.", openRequest, "",
	}
}

func noCourtLetter(place Place) letter {
	line := "We couldn't find the case you sent us. It comes back on " + onDay(place.Dispute.Until) + " unless you show us one before then."
	if place.Dispute.Until.Before(time.Now()) {
		line = "We couldn't find the case you sent us, and the 14 days are over, so it comes back now."
	}
	return letter{"We couldn't find your court case about " + nameOfPlace(place), line, openRequest, weGotWrong}
}

func queueLetter(ctx context.Context, tx pgx.Tx, number int, one letter) error {
	_, err := tx.Exec(ctx, `
		insert into takedown_emails (request, subject, line, action, note) values ($1, $2, $3, $4, $5)
	`, number, one.subject, one.line, one.action, one.note)
	return wrap("queue an email about a takedown request", err)
}

// everyone on staff reads these alerts
func tellRequest(ctx context.Context, tx pgx.Tx, number int, what, line string) error {
	rows, err := tx.Query(ctx, `
		select place.link, place.profile, place.work_name, coalesce(person.role, 'user') <> 'user'
		  from takedown_places place left join users person on person.id = place.account_id
		 where place.request = $1 order by place.position
	`, number)
	if err != nil {
		return fmt.Errorf("read what a takedown request names: %w", err)
	}
	onStaff := false
	places, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Place, error) {
		var place Place
		var name string
		var staff bool
		err := row.Scan(&place.Link, &place.Profile, &name, &staff)
		if name != "" {
			place.Work = &PlaceWork{Name: name}
		}
		onStaff = onStaff || staff
		return place, err
	})
	if err != nil {
		return fmt.Errorf("read what a takedown request names: %w", err)
	}
	about := nameOfAll(places)
	if onStaff {
		about, line = "someone on staff", "An admin can open it."
	}
	return alert.Queue(ctx, tx, alert.Alert{
		Kind: alert.Reports, Title: what + ": " + about, Line: line,
		Path: fmt.Sprintf("/staff/reports?open=T-%d", number),
	})
}

func (s *Service) RunRequests(ctx context.Context, onError func(error)) {
	ticker := time.NewTicker(lettersEvery)
	defer ticker.Stop()
	var looked time.Time
	for {
		var err error
		if time.Since(looked) > backEvery {
			looked = time.Now()
			err = s.BringBack(ctx, looked)
		}
		if err := errors.Join(err, s.SendLetters(ctx)); err != nil && ctx.Err() == nil {
			onError(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) SendLetters(ctx context.Context) error {
	for {
		var id uuid.UUID
		var number, tries int
		var address string
		var one letter
		err := s.pool.QueryRow(ctx, `
			update takedown_emails email set tries = tries + 1, due_at = now() + $1::interval
			  from takedown_requests request
			 where request.number = email.request and email.id = (
			       select id from takedown_emails where due_at <= now() order by due_at for update skip locked limit 1)
			returning email.id, email.request, email.tries, request.email, email.subject, email.line, email.action, email.note
		`, letterLease.String()).Scan(&id, &number, &tries, &address, &one.subject, &one.line, &one.action, &one.note)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("take the next email about a takedown request: %w", err)
		}
		failed := s.sender.SendNotice(ctx, address, account.Notice{
			Subject: one.subject, Line: one.line, Action: one.action, Note: one.note, About: "about a takedown request",
			Link: fmt.Sprintf("%s/takedown/%d?key=%s", s.works.SiteURL(), number, s.requestKey(number)),
		})
		if failed != nil && tries < letterTries {
			if _, err := s.pool.Exec(ctx, `
				update takedown_emails set due_at = now() + make_interval(mins => $2) where id = $1
			`, id, 1<<tries); err != nil {
				return fmt.Errorf("put off an email about a takedown request: %w", err)
			}
			continue
		}
		if _, err := s.pool.Exec(ctx, `delete from takedown_emails where id = $1`, id); err != nil {
			return fmt.Errorf("finish an email about a takedown request: %w", err)
		}
		if failed != nil {
			return fmt.Errorf("gave up on an email about takedown request %d after %d tries", number, tries)
		}
	}
}
