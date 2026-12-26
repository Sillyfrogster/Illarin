package account

import (
	"context"
	"log"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
)

// Notice is an email about a change to an account, with a page to open if it was not the owner
type Notice struct {
	Subject string
	Line    string
	Action  string
	Path    string
	Link    string
}

const (
	notYou  = "If this wasn't you, reset your password now."
	writeUs = "If this wasn't you, write to team@illarin.com."
	mistake = "If you think this is a mistake, write to team@illarin.com. "
)

var (
	noticePasswordChanged = Notice{
		Subject: "Your Illarin password was changed",
		Line:    "Every other device was signed out. " + notYou,
		Action:  "Reset password", Path: "/forgot-password",
	}
	noticePasswordAdded = Notice{
		Subject: "A password was added to your Illarin account",
		Line:    "Every other device was signed out. " + notYou,
		Action:  "Reset password", Path: "/forgot-password",
	}
	noticeDiscordConnected = Notice{
		Subject: "Discord was connected to your Illarin account",
		Line:    "That Discord account can now sign in to it. If this wasn't you, reset your password, then disconnect Discord in your settings.",
		Action:  "Open settings", Path: "/settings",
	}
	noticeEmailChanged = Notice{
		Subject: "Your Illarin email was changed",
		Line:    "This address no longer signs in to your account. " + writeUs,
		Action:  "Open Illarin", Path: "/",
	}
	noticeTwoStepOn = Notice{
		Subject: "Two-step sign-in was turned on",
		Line:    "Your Illarin account now asks for a code when you sign in. " + writeUs,
		Action:  "Open Illarin", Path: "/",
	}
	noticeTwoStepOff = Notice{
		Subject: "Two-step sign-in was turned off",
		Line:    "Your Illarin account now opens without a code. " + notYou,
		Action:  "Open settings", Path: "/settings",
	}
	noticeStaffTurnedOffTwoStep = Notice{
		Subject: "Two-step sign-in was turned off",
		Line:    "Illarin staff turned it off at your request. " + notYou,
		Action:  "Reset password", Path: "/forgot-password",
	}
	noticeClosing = Notice{
		Subject: "Your Illarin account will be deleted",
		Line:    "Your works and profile are hidden now and deleted in 30 days. Sign in before then to keep your account.",
		Action:  "Keep my account", Path: "/sign-in?returnTo=%2Fsettings",
	}
	noticeUnderage = Notice{
		Subject: "Your Illarin account will be deleted",
		Line:    "Accounts are for people 18 and older. Your works and profile are hidden now and deleted in 30 days. Sign in before then to download your data.",
		Action:  "Open Illarin", Path: "/sign-in",
	}
)

// TellStaffTurnedOffTwoStep emails the owner after an admin turned off their two-step sign-in
func (s *Service) TellStaffTurnedOffTwoStep(ctx context.Context, userID uuid.UUID) {
	s.Tell(ctx, userID, noticeStaffTurnedOffTwoStep)
}

// TellModerator emails someone who joined or left the staff
func (s *Service) TellModerator(ctx context.Context, userID uuid.UUID, joined bool) {
	notice := Notice{
		Subject: "You're a moderator on Illarin",
		Line:    "Turn on two-step sign-in in your settings to open the staff pages.",
		Action:  "Open the staff pages", Path: "/staff",
	}
	if !joined {
		notice = Notice{
			Subject: "You're no longer a moderator on Illarin",
			Line:    "The rest of your account stays the same.",
			Action:  "Open Illarin", Path: "/",
		}
	}
	s.Tell(ctx, userID, notice)
}

// an account without a verified address is told nothing
func (s *Service) Tell(ctx context.Context, userID uuid.UUID, notice Notice) {
	owner, err := db.New(s.pool).TwoStepForUser(ctx, uuidValue(userID))
	if err != nil {
		log.Print("account notice failed: could not read the account")
		return
	}
	if owner.EmailVerifiedAt.Valid {
		s.notify(ctx, owner.Email.String, notice)
	}
}

// a notice that can't be sent never undoes the change it is about, and the sender records it
func (s *Service) notify(ctx context.Context, address string, notice Notice) {
	notice.Link = s.siteURL + notice.Path
	_ = s.sender.SendNotice(ctx, address, notice)
}
