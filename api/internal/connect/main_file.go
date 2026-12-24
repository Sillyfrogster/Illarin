package connect

import (
	"context"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrMainFileNotFound = errors.New("no such main file")

type MainFile struct {
	WorkID     uuid.UUID
	ReceiverID uuid.UUID
	Format     string
}

func (s *Sends) MainFile(
	ctx context.Context,
	pathStart string,
	sendID uuid.UUID,
	expires string,
	signature string,
) (MainFile, error) {
	path := pathStart + sendID.String() + "/export"
	if !s.works.ValidSignature(path, expires, signature) {
		return MainFile{}, ErrMainFileNotFound
	}
	row, err := db.New(s.pool).SendForMainFile(ctx, uuidValue(sendID))
	if errors.Is(err, pgx.ErrNoRows) {
		return MainFile{}, ErrMainFileNotFound
	}
	if err != nil {
		return MainFile{}, fmt.Errorf("read the main file of a send: %w", err)
	}
	return MainFile{
		WorkID: uuid.UUID(row.WorkID.Bytes), ReceiverID: uuid.UUID(row.UserID.Bytes),
		Format: row.ChosenFormat.String,
	}, nil
}
