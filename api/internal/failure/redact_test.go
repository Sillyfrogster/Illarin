package failure

import (
	"strings"
	"testing"
)

func TestWhatStaffReadHoldsNothingThatNamesAPersonOrOpensAnAccount(t *testing.T) {
	t.Parallel()
	for raw, private := range map[string]string{
		`send to wren.ash@example.com: refused`:                                  "wren.ash",
		`dial tcp 203.0.113.9:443: connect: refused`:                             "203.0.113.9",
		`read tcp [2001:db8:0:1::5]:443: reset`:                                  "2001:db8",
		`Get "https://discord.com/x?code=abc123&state=9": EOF`:                   "abc123",
		`auth: password=hunter2horse rejected`:                                   "hunter2horse",
		`Authorization: Bearer abcdef rejected`:                                  "abcdef",
		`dial postgres://illarin:mypass@db:5432/illarin: refused`:                "mypass",
		`post https://discord.com/api/webhooks/1/AbCdEf0123456789AbCdEf0123: no`: "AbCdEf0123456789",
		`bad value "` + strings.Repeat("a private prompt ", 8) + `"`:             "private prompt",
	} {
		if said := clean(raw); strings.Contains(said, private) {
			t.Errorf("clean(%q) = %q, which still says %q", raw, said, private)
		}
	}
	kept := `create post: ERROR: duplicate key value violates unique constraint "works_owner_id_name_key" (SQLSTATE 23505)`
	if said := clean(kept); !strings.Contains(said, "SQLSTATE 23505") || !strings.Contains(said, "unique constraint") {
		t.Errorf("clean lost the reason: %q", said)
	}
}
