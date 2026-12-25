package limit

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
)

// Rule is the most one account may do of something in a window; Did is what it is told it did
type Rule struct {
	Action string
	Most   int
	Window time.Duration
	Did    string
}

var (
	Uploads  = Rule{"uploads", 60, time.Hour, "uploaded 60 files in an hour"}
	Pictures = Rule{"pictures", 600, time.Hour, "added 600 pictures in an hour"}
	Saves    = Rule{"saves", 60, time.Minute, "saved 60 times in a minute"}
	Follows  = Rule{"follows", 200, time.Hour, "followed 200 times in an hour"}
	Reports  = Rule{"reports", 20, time.Hour, "sent 20 reports in an hour"}
)

// ruleFor finds the limit on a route. Staff decisions, visits and anything that only reads have none
func ruleFor(method, route string) (Rule, bool) {
	if method == http.MethodGet || method == http.MethodHead {
		return Rule{}, false
	}
	last := route[strings.LastIndex(route, "/")+1:]
	switch last {
	case "follow", "watch":
		return Follows, method != http.MethodDelete
	case "reports":
		return Reports, true
	case "views", "takedown", "final", "again", "adult":
		return Rule{}, false
	case "github-starts":
		return Uploads, true
	case "avatar", "banner", "copy":
		return Pictures, true
	}
	isWork := strings.HasPrefix(route, "/v1/works") || strings.HasPrefix(route, "/v1/assets")
	switch {
	case isWork && method == http.MethodPost && (last == "works" || last == "assets" || last == "original-file" || last == "revisions"):
		return Uploads, true
	case isWork && method == http.MethodPost && last == "media":
		return Pictures, true
	case isWork, strings.HasPrefix(route, "/v1/account/profile"):
		return Saves, true
	}
	return Rule{}, false
}

// Accounts stops a signed-in account that goes over a limit; connected apps have limits of their own
func Accounts(limits *Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		rule, limited := ruleFor(c.Request.Method, c.FullPath())
		if !limited {
			return
		}
		current, err := api.Current(c)
		if err != nil || current == nil {
			return
		}
		if err := limits.TakeFor(c.Request.Context(), current.ID, rule); err != nil {
			Refuse(c, err, "You "+rule.Did+".")
			c.Abort()
		}
	}
}

// Refuse answers what was reached and when to try again
func Refuse(c *gin.Context, err error, said string) {
	var reached *Reached
	if !errors.As(err, &reached) {
		api.Fail(c, err, "Illarin could not do that. Try again.")
		return
	}
	c.Header("Retry-After", strconv.Itoa(reached.Seconds()))
	api.Refuse(c, http.StatusTooManyRequests, said+" Try again in "+words(reached.After)+".")
}

func words(wait time.Duration) string {
	for _, unit := range []struct {
		length time.Duration
		name   string
	}{{time.Hour, "hour"}, {time.Minute, "minute"}, {time.Second, "second"}} {
		if wait > unit.length || unit.length == time.Second {
			many := int((wait + unit.length - 1) / unit.length)
			if many == 1 {
				return "1 " + unit.name
			}
			return fmt.Sprintf("%d %ss", many, unit.name)
		}
	}
	return ""
}
