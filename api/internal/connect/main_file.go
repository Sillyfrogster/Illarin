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
	WorkID          uuid.UUID
	ReceiverID      uuid.UUID
	Format          string
	PublishedNumber int
}

// a version published since the claim closes the file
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
	row, err := db.New(s.pool).OpenSendFile(ctx, uuidValue(sendID))
	if errors.Is(err, pgx.ErrNoRows) {
		return MainFile{}, ErrMainFileNotFound
	}
	if err != nil {
		return MainFile{}, fmt.Errorf("read the main file of a send: %w", err)
	}
	return MainFile{
		WorkID: uuid.UUID(row.WorkID.Bytes), ReceiverID: uuid.UUID(row.UserID.Bytes),
		Format: row.ChosenFormat.String, PublishedNumber: int(row.VersionNumber.Int32),
	}, nil
}
