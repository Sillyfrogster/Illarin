package profile

import (
	"net/http"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
)

const statsDays = 365

func (h *Handlers) Stats(c *gin.Context) {
	owner, ok := api.SignedIn(c, "seeing your numbers")
	if !ok {
		return
	}
	today := time.Now().UTC().Truncate(24 * time.Hour)
	since := today.AddDate(0, 0, 1-statsDays)
	days, versions, err := h.pages.CreatorStats(c.Request.Context(), owner.ID, since)
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not read your numbers.")
		return
	}
	shown := CreatorStats{
		Since: since.Format(time.DateOnly), Until: today.Format(time.DateOnly),
		Days: make([]StatDay, 0, len(days)), Versions: make([]StatVersion, 0, len(versions)),
	}
	for _, day := range days {
		shown.Days = append(shown.Days, StatDay{
			Day: day.Day.Format(time.DateOnly), WorkId: day.WorkID, Downloads: day.Downloads, Follows: day.Follows,
		})
	}
	for _, version := range versions {
		shown.Versions = append(shown.Versions, StatVersion{
			Day: version.Day.Format(time.DateOnly), WorkId: version.WorkID, Name: version.Name,
			Number: version.Number, Initial: version.Initial,
		})
	}
	c.JSON(http.StatusOK, shown)
}
