package health

import (
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
)

func Register(routes api.Routes, s *Service) {
	routes.Handle(http.MethodGet, "/v1/staff/health", routes.Deadlines.JSON, func(c *gin.Context) {
		if _, ok := api.Admin(c, "see how the site is running"); !ok {
			return
		}
		now, err := s.Read(c.Request.Context())
		if err != nil {
			api.Fail(c, err, "The site's checks didn't load. Try again.")
			return
		}
		c.JSON(http.StatusOK, now)
	})
}
