package account_test

import (
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base32"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

const testPassword = "correct horse battery staple"

type visitor struct {
	t      *testing.T
	router http.Handler
	jar    map[string]*http.Cookie
}

func newVisitor(t *testing.T, router http.Handler) *visitor {
	return &visitor{t: t, router: router, jar: map[string]*http.Cookie{}}
}

func (v *visitor) send(method, path, body string) *httptest.ResponseRecorder {
	v.t.Helper()
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Origin", apitest.Site)
	request.Header.Set(api.BrowserHeader, "1")
	request.RemoteAddr = fmt.Sprintf("198.51.100.%d:4000", time.Now().UnixNano()%250+1)
	for _, cookie := range v.jar {
		request.AddCookie(cookie)
	}
	answer := apitest.Send(v.t, v.router, request)
	for _, cookie := range answer.Result().Cookies() {
		if cookie.MaxAge < 0 {
			delete(v.jar, cookie.Name)
		} else {
			v.jar[cookie.Name] = cookie
		}
	}
	return answer
}

func (v *visitor) want(status int, method, path, body string) *httptest.ResponseRecorder {
	v.t.Helper()
	answer := v.send(method, path, body)
	if answer.Code != status {
		v.t.Fatalf("%s %s = %d, want %d. body: %s", method, path, answer.Code, status, answer.Body.String())
	}
	return answer
}

func (v *visitor) signedIn() bool {
	v.t.Helper()
	return !strings.Contains(v.want(200, "GET", "/v1/auth/session", "").Body.String(), `"user":null`)
}

func signInBody(email, password string) string {
	return fmt.Sprintf(`{"email":%q,"password":%q}`, email, password)
}

func securityStack(t *testing.T) (*pgxpool.Pool, http.Handler, *apitest.VerificationOutbox, *visitor) {
	t.Helper()
	outbox := &apitest.VerificationOutbox{}
	router, pool := harness.NewRouterWithSenderAndPool(t, 1<<20, api.DefaultDeadlines(), outbox)
	owner := newVisitor(t, router)
	owner.want(201, "POST", "/v1/auth/sign-up",
		`{"email":"owner@example.com","password":"`+testPassword+`","handle":"careful.owner"}`)
	_, token, _ := strings.Cut(outbox.Messages[0].Link, "token=")
	owner.want(200, "POST", "/v1/auth/verify-email", `{"token":"`+token+`"}`)
	return pool, router, outbox, owner
}

func TestBcryptPasswordRehashedOnSignIn(t *testing.T) {
	t.Parallel()
	pool, router, _, _ := securityStack(t)
	digest := sha256.Sum256([]byte("short"))
	old, err := bcrypt.GenerateFromPassword(digest[:], bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(context.Background(), `update users set password_hash = $1`, string(old)); err != nil {
		t.Fatal(err)
	}

	newVisitor(t, router).want(401, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", "wrong"))
	newVisitor(t, router).want(200, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", "short"))

	var stored string
	if err := pool.QueryRow(context.Background(), `select password_hash from users`).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(stored, "$argon2id$") {
		t.Fatalf("password is still stored as %.8s", stored)
	}
	newVisitor(t, router).want(200, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", "short"))
}

func TestPasswordResetSignsOutEverywhere(t *testing.T) {
	t.Parallel()
	_, router, outbox, owner := securityStack(t)
	owner.want(204, "POST", "/v1/auth/password-reset", `{"email":"owner@example.com"}`)
	_, token, _ := strings.Cut(outbox.PasswordResets[0].Link, "token=")
	newVisitor(t, router).want(204, "POST", "/v1/auth/password-reset/complete",
		`{"token":"`+token+`","password":"a different long one"}`)

	if owner.signedIn() {
		t.Error("the old session still works after a password reset")
	}
}

func TestPasswordChangeNeedsOldPassword(t *testing.T) {
	t.Parallel()
	_, router, _, owner := securityStack(t)
	other := newVisitor(t, router)
	other.want(200, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword))

	owner.want(403, "PUT", "/v1/account/password", `{"password":"a different long one"}`)
	owner.want(200, "PUT", "/v1/account/password", `{"current":"`+testPassword+`","password":"a different long one"}`)

	if !owner.signedIn() || other.signedIn() {
		t.Errorf("signed in here = %v, elsewhere = %v", owner.signedIn(), other.signedIn())
	}
}

func TestWrongGuessesDoNotBlockOwner(t *testing.T) {
	t.Parallel()
	_, router, _, owner := securityStack(t)
	for range 4 {
		newVisitor(t, router).want(401, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", "a wrong guess"))
	}
	newVisitor(t, router).want(429, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", "a wrong guess"))
	newVisitor(t, router).want(429, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword))

	owner.want(204, "POST", "/v1/auth/sign-out", "")
	owner.want(200, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword))
}

func TestTwoStepCodeWorksOnce(t *testing.T) {
	t.Parallel()
	_, router, outbox, owner := securityStack(t)
	var setup struct{ Key string }
	if err := json.Unmarshal(owner.want(200, "POST", "/v1/account/two-step", "").Body.Bytes(), &setup); err != nil {
		t.Fatal(err)
	}
	code := phoneCode(t, setup.Key)
	var backup struct{ Codes []string }
	turned := owner.want(200, "PUT", "/v1/account/two-step", `{"code":"`+code+`"}`)
	if err := json.Unmarshal(turned.Body.Bytes(), &backup); err != nil {
		t.Fatal(err)
	}
	if len(outbox.Notices) != 1 {
		t.Errorf("notices = %v, want one about two-step sign-in", outbox.Notices)
	}

	other := newVisitor(t, router)
	waiting := other.want(200, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword))
	if !strings.Contains(waiting.Body.String(), `"secondStep":true`) || other.jar[api.SessionCookie] != nil {
		t.Fatalf("the password alone started a session: %s", waiting.Body.String())
	}
	other.want(400, "POST", "/v1/auth/second-step", `{"code":"`+code+`"}`)
	other.want(200, "POST", "/v1/auth/second-step", `{"code":"`+backup.Codes[0]+`"}`)
	if !other.signedIn() {
		t.Fatal("a backup code did not sign in")
	}

	again := newVisitor(t, router)
	again.want(200, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword))
	again.want(400, "POST", "/v1/auth/second-step", `{"code":"`+backup.Codes[0]+`"}`)
}

func phoneCode(t *testing.T, key string) string {
	t.Helper()
	secret, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(key)
	if err != nil {
		t.Fatal(err)
	}
	mac := hmac.New(sha1.New, secret)
	_ = binary.Write(mac, binary.BigEndian, time.Now().Unix()/30)
	sum := mac.Sum(nil)
	at := sum[19] & 0x0f
	return fmt.Sprintf("%06d", (binary.BigEndian.Uint32(sum[at:at+4])&0x7fffffff)%1_000_000)
}

func TestEmailChangeNeedsNewOneVerified(t *testing.T) {
	t.Parallel()
	_, router, outbox, owner := securityStack(t)
	owner.want(403, "PATCH", "/v1/account/email", `{"email":"new@example.com","password":"not it"}`)
	owner.want(200, "PATCH", "/v1/account/email", `{"email":"new@example.com","password":"`+testPassword+`"}`)
	newVisitor(t, router).want(200, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword))

	_, token, _ := strings.Cut(outbox.Messages[1].Link, "token=")
	owner.want(200, "POST", "/v1/auth/verify-email", `{"token":"`+token+`"}`)
	newVisitor(t, router).want(200, "POST", "/v1/auth/sign-in", signInBody("new@example.com", testPassword))
	newVisitor(t, router).want(401, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword))
	if len(outbox.Notices) != 1 || !strings.HasPrefix(outbox.Notices[0], "owner@example.com: ") {
		t.Errorf("notices = %v, want one to the old address", outbox.Notices)
	}
}

func TestClosingAccountHidesWorks(t *testing.T) {
	t.Parallel()
	pool, router, _, owner := securityStack(t)
	kept, binned := seedOwnedWork(t, pool, false), seedOwnedWork(t, pool, true)

	owner.want(403, "POST", "/v1/account/closing", `{"password":"not it"}`)
	owner.want(204, "POST", "/v1/account/closing", `{"password":"`+testPassword+`"}`)
	if owner.signedIn() {
		t.Error("closing left the device signed in")
	}
	if !workDeleted(t, pool, kept) {
		t.Error("a work of a closing account is still up")
	}
	newVisitor(t, router).want(404, "GET", "/v1/profiles/careful.owner", "")

	owner.want(200, "POST", "/v1/auth/sign-in", signInBody("owner@example.com", testPassword))
	owner.want(204, "DELETE", "/v1/account/closing", "")
	if workDeleted(t, pool, kept) || !workDeleted(t, pool, binned) {
		t.Error("keeping the account should bring back only what closing hid")
	}
}

func TestAgeAnswerClosesOrKeepsAccount(t *testing.T) {
	t.Parallel()
	pool, _, _, owner := securityStack(t)
	kept := seedOwnedWork(t, pool, false)

	owner.want(204, "PUT", "/v1/account/age", `{"adult":false}`)
	if !owner.signedIn() || !workDeleted(t, pool, kept) {
		t.Error("saying no should hide the works and leave the owner signed in to download their data")
	}

	owner.want(204, "PUT", "/v1/account/age", `{"adult":true}`)
	if workDeleted(t, pool, kept) {
		t.Error("saying yes afterwards should bring the works back")
	}
	owner.want(409, "PUT", "/v1/account/age", `{"adult":false}`)
	if workDeleted(t, pool, kept) {
		t.Error("an adult's account closed without a password")
	}
}

func TestClosedAccountRemovedAfter30Days(t *testing.T) {
	t.Parallel()
	pool, _, _, owner := securityStack(t)
	accounts := apitest.NewAccounts(pool, &apitest.VerificationOutbox{}, nil, nil)
	uploaded := seedOwnedWork(t, pool, false)
	if _, err := pool.Exec(t.Context(), `
		insert into upload_operations (id, owner_id, filename, status, work_id)
		select gen_random_uuid(), owner_id, 'one.png', 'success', id from works where id = $1
	`, uploaded); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(), `
		insert into posts (id, author_id, category_id, title, body, status, slug, published_at)
		select gen_random_uuid(), users.id, category.id, 'A post', '', 'published', 'a-post', now()
		  from users, (select id from blog_categories limit 1) category
	`); err != nil {
		t.Fatal(err)
	}
	owner.want(204, "POST", "/v1/account/closing", `{"password":"`+testPassword+`"}`)

	left := func(at time.Duration) (users, works int) {
		t.Helper()
		if err := accounts.RemoveClosed(context.Background(), time.Now().Add(at)); err != nil {
			t.Fatalf("remove closed accounts: %v", err)
		}
		if err := pool.QueryRow(context.Background(),
			`select (select count(*) from users), (select count(*) from works)`).Scan(&users, &works); err != nil {
			t.Fatal(err)
		}
		return users, works
	}
	if users, works := left(29 * 24 * time.Hour); users != 1 || works != 1 {
		t.Fatalf("after 29 days %d accounts and %d works are left, want both kept", users, works)
	}
	if users, works := left(31 * 24 * time.Hour); users != 0 || works != 0 {
		t.Fatalf("after 31 days %d accounts and %d works are left, want none", users, works)
	}
}

func seedOwnedWork(t *testing.T, pool *pgxpool.Pool, deleted bool) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := pool.Exec(context.Background(), `
		insert into works (id, type, owner_id, lifecycle, visibility, deleted_at, recoverable_until)
		select $1, 'character', id, 'published', 'listed',
		       case when $2 then now() - interval '1 day' end, case when $2 then now() + interval '29 days' end
		  from users limit 1
	`, id, deleted); err != nil {
		t.Fatalf("seed work: %v", err)
	}
	for _, sql := range []string{
		`insert into work_versions (work_id, name) values ($1, 'A work')`,
		`select publish_draft($1, null, null, null)`,
	} {
		if _, err := pool.Exec(context.Background(), sql, id); err != nil {
			t.Fatalf("record version: %v", err)
		}
	}
	return id
}

func workDeleted(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) bool {
	t.Helper()
	var deleted bool
	if err := pool.QueryRow(context.Background(), `select deleted_at is not null from works where id = $1`, id).Scan(&deleted); err != nil {
		t.Fatal(err)
	}
	return deleted
}
