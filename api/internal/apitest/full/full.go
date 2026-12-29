// Package full registers every route the server has, for tests outside the package that holds them
package full

import (
	"net/http"

	protocol "github.com/Sillyfrogster/Illarin/api"
	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/blog"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/download"
	"github.com/Sillyfrogster/Illarin/api/internal/failure"
	"github.com/Sillyfrogster/Illarin/api/internal/health"
	"github.com/Sillyfrogster/Illarin/api/internal/image"
	"github.com/Sillyfrogster/Illarin/api/internal/limit"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/profile"
	"github.com/Sillyfrogster/Illarin/api/internal/setup"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/Sillyfrogster/Illarin/api/internal/style"
	"github.com/Sillyfrogster/Illarin/api/internal/support"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/version"
	"github.com/gin-gonic/gin"
)

// Harness builds test routers that serve every route
var Harness = apitest.Harness{Register: Register}

func Register(r *gin.Engine, s apitest.Services, d api.Deadlines) error {
	if err := d.Check(); err != nil {
		return err
	}
	routes := api.NewRoutes(r.Group(
		"",
		api.Failures(s.Failures.Note),
		api.NoStoreCredentialResponses(),
		api.GuardBrowserMutations(s.Apps.BrowserOrigin()),
		api.Sessions(s.Accounts.Current),
		limit.Accounts(s.Limits),
	), d)
	routes.Handle(http.MethodGet, "/healthz", d.JSON, ok)
	routes.Handle(http.MethodGet, "/readyz", d.JSON, ok)
	routes.Handle(http.MethodGet, "/protocol", d.JSON, protocolDocument)

	downloads := download.NewHandlers(s.Downloads, s.Accounts)
	posts := blog.NewHandlers(s.Blog, s.Accounts, s.MaxUploadBytes)

	account.Register(routes, account.NewHandlers(s.Accounts, s.Blog, s.Limits))
	profile.Register(routes, profile.NewHandlers(s.Accounts, s.Pages, s.Versions, s.Notifications, s.MaxUploadBytes))
	notify.Register(routes, notify.NewHandlers(s.Notifications))
	page.Register(routes, page.NewHandlers(s.Pages, s.Accounts, s.Sends, s.Notifications))
	version.Register(routes, version.NewHandlers(s.Versions))
	upload.Register(routes, upload.NewHandlers(s.Uploads, s.MaxUploadBytes))
	upload.RegisterGitHubReleases(routes, s.GitHubReleases)
	download.Register(routes, downloads)
	image.Register(routes, image.NewHandlers(s.Works, s.Accounts, s.Blog, s.Photos, s.MaxUploadBytes))
	private.Register(routes, private.NewHandlers(private.NewService(s.Works.Pool())))
	connect.Register(routes, connect.NewHandlers(s.Apps, s.Sends, downloads))
	blog.Register(routes, posts)
	setup.Register(routes, setup.NewHandlers(s.Setups, s.Accounts))
	staff.Register(routes, staff.NewHandlers(s.Staff, s.Accounts, s.Alerts, s.Limits))
	failure.Register(routes, failure.NewHandlers(s.Failures, s.Limits))
	health.Register(routes, s.Health)
	style.Register(routes, s.Styles)
	support.Register(routes, s.Support)
	return nil
}

func ok(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

func protocolDocument(c *gin.Context) {
	c.Header("X-Content-Type-Options", "nosniff")
	c.Data(http.StatusOK, "text/plain; charset=utf-8", protocol.Protocol)
}
