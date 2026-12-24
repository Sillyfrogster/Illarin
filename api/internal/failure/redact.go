package failure

import (
	"net/url"
	"regexp"
	"strings"
)

const whyLimit = 600

var (
	emails    = regexp.MustCompile(`[^\s"'<>:=]+@[^\s"'<>:=]+\.[^\s"'<>:=,;)]+`)
	ids       = regexp.MustCompile(`(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b`)
	ipv4      = regexp.MustCompile(`\b\d{1,3}(?:\.\d{1,3}){3}\b`)
	ipv6      = regexp.MustCompile(`(?i)\[?\b(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{0,4}\b\]?`)
	secret    = regexp.MustCompile(`(?i)\b(password|passwd|pwd|secret|token|key|code|authorization)(\s*[=:]\s*|\s+)["']?[^\s"',;&]+`)
	bearer    = regexp.MustCompile(`(?i)\bbearer\s+[^\s"',;&]+`)
	logins    = regexp.MustCompile(`://[^/\s@]+@`)
	addresses = regexp.MustCompile(`(https?://[^\s"'?#]+)[?#][^\s"']*`)
	quoted    = regexp.MustCompile(`"[^"]{60,}"`)
	long      = regexp.MustCompile(`\b[A-Za-z0-9_-]{24,}\b`)
	numbers   = regexp.MustCompile(`\d+`)
)

// clean takes out what could name a person or open something, since staff read the rest
func clean(raw string) string {
	why := strings.ToValidUTF8(raw, "")
	why = addresses.ReplaceAllString(why, "$1")
	why = logins.ReplaceAllString(why, "://(hidden)@")
	why = bearer.ReplaceAllString(why, "(hidden)")
	why = secret.ReplaceAllString(why, "$1$2(hidden)")
	why = emails.ReplaceAllString(why, "(email)")
	why = ids.ReplaceAllString(why, "(id)")
	why = ipv4.ReplaceAllString(why, "(address)")
	why = ipv6.ReplaceAllString(why, "(address)")
	why = quoted.ReplaceAllString(why, `"(hidden)"`)
	why = long.ReplaceAllStringFunc(why, func(word string) string {
		if strings.ContainsAny(word, "0123456789") {
			return "(hidden)"
		}
		return word
	})
	return cut(why, whyLimit)
}

func cut(said string, limit int) string {
	runes := []rune(strings.TrimSpace(said))
	if len(runes) > limit {
		return string(runes[:limit]) + "…"
	}
	return string(runes)
}

func pagePath(raw string) string {
	address, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return cut(address.Path, 200)
}
