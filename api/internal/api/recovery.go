package api

import (
	"fmt"
	"log"
	nethttp "net/http"

	"github.com/gin-gonic/gin"
)

// Recovery answers 500 after a panic, and lets a deliberate abort cut the connection
func Recovery(logger *log.Logger) gin.HandlerFunc {
	return gin.CustomRecoveryWithWriter(nil, func(c *gin.Context, recovered any) {
		if recovered == nethttp.ErrAbortHandler {
			panic(recovered)
		}
		route := c.FullPath()
		if route == "" {
			route = "unmatched route"
		}
		logger.Printf(
			"panic recovered while handling %s %s (%T)",
			c.Request.Method,
			route,
			recovered,
		)
		c.Abort()
		if c.Writer.Written() {
			noted(c, fmt.Errorf("panic: %v", recovered), "Illarin stopped halfway through an answer.")
			return
		}
		Fail(c, fmt.Errorf("panic: %v", recovered), "Something went wrong. Try again.")
	})
}
