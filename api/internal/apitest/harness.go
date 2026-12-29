package apitest

import (
	"context"
	"net/http"
	"net/url"
	"sync"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/blog"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/download"
	"github.com/Sillyfrogster/Illarin/api/internal/failure"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/extension"
	"github.com/Sillyfrogster/Illarin/api/internal/health"
	"github.com/Sillyfrogster/Illarin/api/internal/limit"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/photo"
	"github.com/Sillyfrogster/Illarin/api/internal/setup"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/style"
	"github.com/Sillyfrogster/Illarin/api/internal/support"
	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/version"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

func init() {
	gin.SetMode(gin.TestMode)
}

// Services are the running parts a test router serves
type Services struct {
	Works          *work.Service
	Pages          *page.Service
	Versions       *version.Service
	Uploads        *upload.Service
	GitHubReleases *upload.GitHubReleases
	Downloads      *download.Service
	Accounts       *account.Service
	Apps           *connect.Apps
	Sends          *connect.Sends
	Blog           *blog.Service
	Alerts         *alert.Service
	Failures       *failure.Service
	Health         *health.Service
	Limits         *limit.Service
	Notifications  *notify.Service
	Photos         *photo.Service
	Setups         *setup.Service
	Staff          *staff.Service
	Styles         *style.Service
	Support        *support.Service
	MaxUploadBytes int64
}

// Register puts every route on a router, the way the server does
type Register func(r *gin.Engine, services Services, deadlines api.Deadlines) error

// Harness builds test routers with one way of registering routes
type Harness struct {
	Register Register
}

// routerWorks finds the works a router serves, for helpers that are given only the router
var routerWorks sync.Map

// Ready is a readiness check that always passes
func Ready(context.Context) error { return nil }

func (h Harness) NewRouter(t *testing.T) *gin.Engine {
	t.Helper()
	return h.NewRouterWithCeiling(t, 1<<20)
}

func (h Harness) NewRouterWithCeiling(t *testing.T, maxUploadBytes int64) *gin.Engine {
	t.Helper()
	return h.NewRouterWith(t, maxUploadBytes, api.DefaultDeadlines())
}

func (h Harness) NewRouterWith(t *testing.T, maxUploadBytes int64, deadlines api.Deadlines) *gin.Engine {
	t.Helper()
	return h.NewRouterWithSender(t, maxUploadBytes, deadlines, &VerificationOutbox{})
}

func (h Harness) NewRouterWithSender(
	t *testing.T,
	maxUploadBytes int64,
	deadlines api.Deadlines,
	sender account.EmailSender,
) *gin.Engine {
	t.Helper()
	return h.RegisterRouter(t, NewServices(t, maxUploadBytes, sender), deadlines)
}

func (h Harness) NewRouterWithSenderAndPool(
	t *testing.T,
	maxUploadBytes int64,
	deadlines api.Deadlines,
	sender account.EmailSender,
) (*gin.Engine, *pgxpool.Pool) {
	t.Helper()
	router, pool, _ := h.NewRouterWithSenderPoolAndServices(t, maxUploadBytes, deadlines, sender)
	return router, pool
}

func (h Harness) NewRouterWithSenderPoolAndServices(
	t *testing.T,
	maxUploadBytes int64,
	deadlines api.Deadlines,
	sender account.EmailSender,
) (*gin.Engine, *pgxpool.Pool, Services) {
	t.Helper()
	pool := testdb.Connect(t)
	services := NewServicesWithPool(t, pool, maxUploadBytes, sender)
	return h.RegisterRouter(t, services, deadlines), pool, services
}

func NewServices(t *testing.T, maxUploadBytes int64, sender account.EmailSender) Services {
	t.Helper()
	return NewServicesWithPool(t, testdb.Connect(t), maxUploadBytes, sender)
}

func NewServicesWithPool(
	t *testing.T,
	pool *pgxpool.Pool,
	maxUploadBytes int64,
	sender account.EmailSender,
) Services {
	t.Helper()
	return NewServicesWithSends(t, pool, maxUploadBytes, sender, SendSettings())
}

func NewServicesWithSends(
	t *testing.T,
	pool *pgxpool.Pool,
	maxUploadBytes int64,
	sender account.EmailSender,
	settings connect.Settings,
) Services {
	t.Helper()
	blob, err := storage.NewStore(pool, t.TempDir())
	if err != nil {
		t.Fatalf("storage: %v", err)
	}
	works := work.NewService(pool, Registry(t), blob)
	accounts := NewAccounts(pool, sender, nil, MediaLibrary(blob))
	apps := NewAppsService(pool)
	sends := connect.NewSends(pool, works, apps, settings)
	versions := version.NewService(pool, works)
	pages := page.NewService(pool, works)
	uploads := upload.NewService(pool, works, NoPictures)
	return Services{
		Works:          works,
		Pages:          pages,
		Versions:       versions,
		Uploads:        uploads,
		GitHubReleases: upload.NewGitHubReleases(uploads, versions, ProofKey),
		Downloads:      download.NewService(pool, works),
		Accounts:       accounts,
		Apps:           apps,
		Sends:          sends,
		Blog:           blog.NewService(pool, MediaLibrary(blob)),
		Alerts:         NewAlerts(pool, sender, nil),
		Failures:       failure.NewService(pool),
		Health:         health.NewService(pool, health.Disk{Path: "/"}),
		Limits:         limit.NewService(pool, ProofKey),
		Notifications:  notify.NewService(pool, works, accounts, sends),
		Photos:         photo.NewService(pool, works.Store(), MediaLibrary(works.Store()), "", nil),
		Setups:         setup.NewService(pool, pages, sends),
		Staff:          staff.NewService(works, ProofKey, sender),
		Styles:         style.NewService(pool),
		Support:        support.NewService(pool, support.PatreonSettings{}),
		MaxUploadBytes: maxUploadBytes,
	}
}

// NewServicesOver builds services over an existing pool, store and work service
func NewServicesOver(
	pool *pgxpool.Pool,
	blobs storage.Store,
	works *work.Service,
	sender account.EmailSender,
	provider account.DiscordProvider,
) Services {
	apps := NewAppsService(pool)
	accounts := NewAccounts(pool, sender, provider, MediaLibrary(blobs))
	sends := NewSendsService(pool, works, apps)
	versions := version.NewService(pool, works)
	pages := page.NewService(pool, works)
	uploads := upload.NewService(pool, works, NoPictures)
	return Services{
		Works:          works,
		Pages:          pages,
		Versions:       versions,
		Uploads:        uploads,
		GitHubReleases: upload.NewGitHubReleases(uploads, versions, ProofKey),
		Downloads:      download.NewService(pool, works),
		Accounts:       accounts,
		Apps:           apps,
		Sends:          sends,
		Blog:           blog.NewService(pool, MediaLibrary(blobs)),
		Alerts:         NewAlerts(pool, sender, nil),
		Failures:       failure.NewService(pool),
		Health:         health.NewService(pool, health.Disk{Path: "/"}),
		Limits:         limit.NewService(pool, ProofKey),
		Notifications:  notify.NewService(pool, works, accounts, sends),
		Photos:         photo.NewService(pool, works.Store(), MediaLibrary(works.Store()), "", nil),
		Setups:         setup.NewService(pool, pages, sends),
		Staff:          staff.NewService(works, ProofKey, sender),
		Styles:         style.NewService(pool),
		Support:        support.NewService(pool, support.PatreonSettings{}),
		MaxUploadBytes: 1 << 20,
	}
}

func (h Harness) NewRouterWithDiscord(t *testing.T, provider account.DiscordProvider) *gin.Engine {
	t.Helper()
	r, _, _ := h.NewDiscordStack(t, provider)
	return r
}

func (h Harness) NewRouterWithDiscordAndOutbox(
	t *testing.T,
	provider account.DiscordProvider,
) (*gin.Engine, *VerificationOutbox) {
	t.Helper()
	r, outbox, _ := h.NewDiscordStack(t, provider)
	return r, outbox
}

func (h Harness) NewDiscordStack(
	t *testing.T,
	provider account.DiscordProvider,
) (*gin.Engine, *VerificationOutbox, *pgxpool.Pool) {
	t.Helper()
	pool := testdb.Connect(t)
	blob, err := storage.NewStore(pool, t.TempDir())
	if err != nil {
		t.Fatalf("storage: %v", err)
	}
	works := work.NewService(pool, Registry(t), blob)
	outbox := &VerificationOutbox{}
	services := NewServicesOver(pool, blob, works, outbox, provider)
	return h.RegisterRouter(t, services, api.DefaultDeadlines()), outbox, pool
}

func (h Harness) RegisterRouter(t *testing.T, services Services, deadlines api.Deadlines) *gin.Engine {
	t.Helper()
	r := gin.New()
	if err := h.Register(r, services, deadlines); err != nil {
		t.Fatalf("register: %v", err)
	}
	routerWorks.Store(http.Handler(r), services.Works)
	t.Cleanup(func() { routerWorks.Delete(http.Handler(r)) })
	return r
}

func (h Harness) NewVerifiedRouter(t *testing.T) (*gin.Engine, *http.Cookie) {
	t.Helper()
	return h.NewVerifiedRouterWith(t, 1<<20, api.DefaultDeadlines())
}

func (h Harness) NewVerifiedRouterWith(
	t *testing.T,
	maxUploadBytes int64,
	deadlines api.Deadlines,
) (*gin.Engine, *http.Cookie) {
	t.Helper()
	router, session, _ := h.NewVerifiedRouterWithService(t, maxUploadBytes, deadlines)
	return router, session
}

func (h Harness) NewVerifiedRouterWithService(
	t *testing.T,
	maxUploadBytes int64,
	deadlines api.Deadlines,
) (*gin.Engine, *http.Cookie, *work.Service) {
	t.Helper()
	_, router, session, works := h.NewVerifiedRoutersWithService(t, maxUploadBytes, deadlines)
	return router, session, works
}

func (h Harness) NewVerifiedRoutersWithService(
	t *testing.T,
	maxUploadBytes int64,
	deadlines api.Deadlines,
) (*gin.Engine, *gin.Engine, *http.Cookie, *work.Service) {
	t.Helper()
	setupRouter, router, session, works, _ := h.NewVerifiedRoutersWithPool(t, maxUploadBytes, deadlines)
	return setupRouter, router, session, works
}

func (h Harness) NewVerifiedRoutersWithPool(
	t *testing.T,
	maxUploadBytes int64,
	deadlines api.Deadlines,
) (*gin.Engine, *gin.Engine, *http.Cookie, *work.Service, *pgxpool.Pool) {
	t.Helper()
	outbox := &VerificationOutbox{}
	setupRouter, pool, services := h.NewRouterWithSenderPoolAndServices(
		t, maxUploadBytes, api.DefaultDeadlines(), outbox,
	)
	session := VerifiedSignUp(t, setupRouter, outbox, "verified@example.com", "verified.creator")
	return setupRouter, h.RegisterRouter(t, services, deadlines), session, services.Works, pool
}

func (h Harness) NewVerifiedUploadRouter(
	t *testing.T,
	registry *format.Registry,
) (*gin.Engine, *http.Cookie, *work.Service) {
	t.Helper()
	router, session, works, _ := h.NewVerifiedUploadRouterWithSettings(t, registry, work.DefaultUploadSettings())
	return router, session, works
}

func (h Harness) NewVerifiedUploadRouterWithPool(
	t *testing.T,
	registry *format.Registry,
) (*gin.Engine, *http.Cookie, *work.Service, *pgxpool.Pool) {
	t.Helper()
	return h.NewVerifiedUploadRouterWithSettings(t, registry, work.DefaultUploadSettings())
}

func (h Harness) NewVerifiedUploadRouterWithSettings(
	t *testing.T,
	registry *format.Registry,
	settings work.UploadSettings,
) (*gin.Engine, *http.Cookie, *work.Service, *pgxpool.Pool) {
	t.Helper()
	return h.NewVerifiedUploadRouterWithStore(t, registry, settings, nil)
}

func (h Harness) NewVerifiedUploadRouterWithStore(
	t *testing.T,
	registry *format.Registry,
	settings work.UploadSettings,
	decorate func(storage.Store) storage.Store,
) (*gin.Engine, *http.Cookie, *work.Service, *pgxpool.Pool) {
	t.Helper()
	return h.NewVerifiedUploadRouterWithStoreFactory(t, registry, settings,
		func(pool *pgxpool.Pool) (storage.Store, error) {
			blobs, err := storage.NewStore(pool, t.TempDir())
			if err == nil && decorate != nil {
				blobs = decorate(blobs)
			}
			return blobs, err
		},
	)
}

func (h Harness) NewVerifiedUploadRouterWithStoreFactory(
	t *testing.T,
	registry *format.Registry,
	settings work.UploadSettings,
	storeFactory func(*pgxpool.Pool) (storage.Store, error),
) (*gin.Engine, *http.Cookie, *work.Service, *pgxpool.Pool) {
	t.Helper()
	pool := testdb.Connect(t)
	blobs, err := storeFactory(pool)
	if err != nil {
		t.Fatalf("storage: %v", err)
	}
	if registry.Empty() {
		if err := registry.Register(OpaqueModule{}); err != nil {
			t.Fatalf("register test format: %v", err)
		}
	}
	works := work.NewServiceWithUploadSettings(pool, registry, blobs, settings)
	outbox := &VerificationOutbox{}
	services := NewServicesOver(pool, blobs, works, outbox, nil)
	setup := h.RegisterRouter(t, services, api.DefaultDeadlines())
	session := SignUp(t, setup, "verified@example.com", "verified.creator")
	verificationURL, err := url.Parse(outbox.Messages[0].Link)
	if err != nil {
		t.Fatalf("parse verification link: %v", err)
	}
	verified := SendFromSite(t, setup, http.MethodPost, "/v1/auth/verify-email",
		`{"token":"`+verificationURL.Query().Get("token")+`"}`)
	if verified.Code != http.StatusOK {
		t.Fatalf("verify test account: %d %s", verified.Code, verified.Body.String())
	}
	return h.RegisterRouter(t, services, api.DefaultDeadlines()), session, works, pool
}

// NewExtensionRouter serves a signed-in creator with every extension format registered
func (h Harness) NewExtensionRouter(t *testing.T) (*gin.Engine, *http.Cookie, *work.Service, *pgxpool.Pool) {
	t.Helper()
	registry := format.NewRegistry()
	for _, module := range extension.Modules() {
		if err := registry.Register(module); err != nil {
			t.Fatalf("register %s: %v", module.ID(), err)
		}
	}
	return h.NewVerifiedUploadRouterWithPool(t, registry)
}
