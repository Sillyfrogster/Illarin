package notify

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// a review is usually written just after the work is added, so this waits for it
const reviewWait = 10 * time.Minute

func recordRecommendation(ctx context.Context, tx pgx.Tx, by, owner, work uuid.UUID) error {
	name, err := nameOf(ctx, tx, work)
	if err != nil {
		return err
	}
	return Record(ctx, tx, Event{
		Type: WorkRecommended, Account: &owner, Work: &work, By: &by, Wait: reviewWait, Words: Words{WorkName: name},
	})
}

func recordFailedDelivery(ctx context.Context, tx pgx.Tx, failed connect.FailedDelivery) error {
	name, err := nameOf(ctx, tx, failed.WorkID)
	if err != nil {
		return err
	}
	return Record(ctx, tx, Event{
		Type: DeliveryFailed, Account: &failed.UserID, Work: &failed.WorkID,
		Words: Words{
			WorkName: name, Reason: string(failed.Reason), AppName: failed.AppName, AppSaid: failed.AppSaid,
			ConnectedAppID: &failed.ConnectedAppID,
		},
	})
}

func StopDeliveries(ctx context.Context, tx pgx.Tx, work uuid.UUID) error {
	stopped, err := connect.StopSends(ctx, tx, work)
	if err != nil {
		return err
	}
	for _, failed := range stopped {
		if err := recordFailedDelivery(ctx, tx, failed); err != nil {
			return err
		}
	}
	return nil
}

func nameOf(ctx context.Context, tx pgx.Tx, work uuid.UUID) (string, error) {
	var name string
	if err := tx.QueryRow(ctx, `select name from shown_works where id = $1`, work).Scan(&name); err != nil {
		return "", fmt.Errorf("read the name of a work to tell someone about: %w", err)
	}
	return name, nil
}

// emails only staff decisions on works and setups
func (s *Service) email(ctx context.Context, event recorded) error {
	if event.Account == nil {
		return nil
	}
	var words Words
	if err := json.Unmarshal(event.Words, &words); err != nil {
		return fmt.Errorf("read the words of a notification to email: %w", err)
	}
	notice := account.Notice{Action: "Open Illarin", Path: "/"}
	if event.Work != nil {
		notice.Action, notice.Path = "Open "+words.WorkName, "/a/"+event.Work.String()
	}
	if event.Setup != nil {
		notice.Action, notice.Path = "Open "+words.WorkName, "/s/"+event.Setup.String()
	}
	if words.Claimant != "" || words.Picture {
		notice.Subject, notice.Line, notice.Note = requestWords(event.Type, words)
		s.accounts.Tell(ctx, *event.Account, notice)
		return nil
	}
	switch event.Type {
	case WorkTakenDown, SetupTakenDown:
		notice.Subject = "Illarin staff took down " + words.WorkName
		notice.Line = "Nobody else can open it now. You can change it and ask staff to look again."
	case WorkKeptDown:
		notice.Subject = words.WorkName + " stays down"
		notice.Line = "Illarin staff looked again, and this decision is final. You can still download it."
	case SetupKeptDown:
		notice.Subject = words.WorkName + " stays down"
		notice.Line = "Illarin staff looked again, and this decision is final. The works in it aren't affected."
	case WorkErased:
		notice.Subject = "Illarin staff erased " + words.WorkName
		notice.Line = "Every version and picture is gone for good."
	default:
		return nil
	}
	if words.Reason != "" {
		notice.Line += " They wrote: " + words.Reason
	}
	s.accounts.Tell(ctx, *event.Account, notice)
	return nil
}

func requestWords(event Type, words Words) (subject, line, note string) {
	switch {
	case event == WorkRestored:
		return words.WorkName + " is back", words.Claimant +
			" didn't show us a court case in time. The claim doesn't count against your account anymore.", ""
	case event == WorkKeptDown:
		return words.WorkName + " stays down", words.Claimant +
			" has gone to court over it. It stays down until that's decided.", ""
	case words.Picture:
		return words.WorkName + " was taken down", words.Reason + " You can take the picture out and ask staff to look again.", ""
	}
	switch words.Claims {
	case 1:
		note = "You have one upheld claim. An account with three is closed."
	case 2:
		note = "You have two upheld claims. An account with three is closed."
	default:
		note = fmt.Sprintf("You have %d upheld claims", words.Claims) + ", so an admin will close your account. A claim you dispute doesn't count once your work is back."
	}
	return words.WorkName + " was taken down", words.Claimant +
		" says it uses their work. You can dispute the claim, or fix it and ask staff to look again.", note
}
