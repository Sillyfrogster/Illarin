package health

import (
	"context"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
)

type watched struct {
	account.EmailSender
	health *Service
}

// Watch records whether each email a sender is given was accepted
func (s *Service) Watch(sender account.EmailSender) account.EmailSender {
	return watched{EmailSender: sender, health: s}
}

func (w watched) SendVerification(ctx context.Context, address, link string) error {
	return w.saw(ctx, w.EmailSender.SendVerification(ctx, address, link))
}

func (w watched) SendPasswordReset(ctx context.Context, address, link string) error {
	return w.saw(ctx, w.EmailSender.SendPasswordReset(ctx, address, link))
}

func (w watched) SendNotice(ctx context.Context, address string, notice account.Notice) error {
	return w.saw(ctx, w.EmailSender.SendNotice(ctx, address, notice))
}

func (w watched) saw(ctx context.Context, err error) error {
	w.health.emailed(ctx, err)
	return err
}
