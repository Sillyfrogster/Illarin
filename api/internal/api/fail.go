package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
)

const failuresKey = "illarin.failures"

// Failure is something that broke while answering a request, or in a background job
type Failure struct {
	What  string
	Place string
	Page  string
	Err   error
}

// Failures lets Fail record what broke; note answers the short code the visitor is shown
func Failures(note func(ctx context.Context, one Failure) string) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Set(failuresKey, note)
		c.Next()
	}
}

// Fail answers 500 with a code that staff can look up, and records err for them
func Fail(c *gin.Context, err error, message string) {
	Refuse(c, http.StatusInternalServerError, Noted(c, err, message))
}

// Noted records err and answers the message with its code, for a feature with its own error body
func Noted(c *gin.Context, err error, message string) string {
	if code := noted(c, err, message); code != "" {
		return message + " Error " + code + "."
	}
	return message
}

func noted(c *gin.Context, err error, message string) string {
	note, found := c.Get(failuresKey)
	left := errors.Is(c.Request.Context().Err(), context.Canceled)
	if !found || left {
		return ""
	}
	return note.(func(context.Context, Failure) string)(
		context.WithoutCancel(c.Request.Context()),
		Failure{What: message, Place: c.Request.Method + " " + c.FullPath(), Page: c.GetHeader("X-Illarin-Page"), Err: err},
	)
}
