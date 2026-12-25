package api

import (
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// BrowserHeader is the header the site sends on every change it asks for
const BrowserHeader = "X-Illarin-Request"

const openFromIllarin = "Open this action from Illarin and try again."

// a sign-in carries no session yet, but another site must not be able to send one either
func GuardBrowserMutations(origin string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method == http.MethodGet ||
			c.Request.Method == http.MethodHead ||
			c.Request.Method == http.MethodOptions {
			c.Next()
			return
		}

		_, err := c.Cookie(SessionCookie)
		signingIn := strings.HasPrefix(c.FullPath(), "/v1/auth/")
		if errors.Is(err, http.ErrNoCookie) && !signingIn {
			c.Next()
			return
		}
		if !FromBrowser(c, origin) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": openFromIllarin})
			return
		}
		c.Next()
	}
}

// FromBrowser reports whether the site at origin sent the request
func FromBrowser(c *gin.Context, origin string) bool {
	return c.GetHeader(BrowserHeader) == "1" && c.GetHeader("Origin") == origin
}

// RequireBrowser answers 403 unless the site at origin sent the request
func RequireBrowser(c *gin.Context, origin string) bool {
	if FromBrowser(c, origin) {
		return true
	}
	Refuse(c, http.StatusForbidden, openFromIllarin)
	return false
}

// FromIllarin answers 403 unless the request carries exactly one browser header
func FromIllarin(c *gin.Context) bool {
	if len(c.Request.Header.Values(BrowserHeader)) == 1 {
		return true
	}
	Refuse(c, http.StatusForbidden, openFromIllarin)
	return false
}
