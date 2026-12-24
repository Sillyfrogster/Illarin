package testdb

import (
	"context"
	"testing"
)

func TestBlobDigestIsUnique(t *testing.T) {
	t.Parallel()
	pool := Connect(t)
	digest := make([]byte, 32)

	_, err := pool.Exec(context.Background(),
		`insert into blobs (id, sha256, byte_size, storage_key)
		 values (gen_random_uuid(), $1, 1, 'first')`, digest)
	if err != nil {
		t.Fatalf("insert first blob: %v", err)
	}
	_, err = pool.Exec(context.Background(),
		`insert into blobs (id, sha256, byte_size, storage_key)
		 values (gen_random_uuid(), $1, 1, 'second')`, digest)
	if err == nil {
		t.Fatal("the same digest was stored twice")
	}
}
