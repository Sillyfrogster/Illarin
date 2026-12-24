package discord

import (
	"encoding/json"
	"testing"
	"time"
)

func TestOnlyADiscordWebhookAddressIsACapability(t *testing.T) {
	t.Parallel()
	for _, raw := range []string{
		"https://example.com/api/webhooks/123/token",
		"http://discord.com/api/webhooks/123/token",
		"https://discord.com/api/webhooks/123",
		"https://discord.com/api/webhooks/notanid/token",
		"https://discord.com/api/webhooks/1234567890123456789/token/messages/1",
		"https://discord.com/api/v10/webhooks/1234567890123456789/token",
		"https://discord.com/api/webhooks/1234567890123456789/",
	} {
		if _, err := ReadCapability(raw); err == nil {
			t.Errorf("%q was accepted", raw)
		}
	}
}

type announcement struct {
	Content string `json:"content"`
	Embeds  []struct {
		Title       string `json:"title"`
		Description string `json:"description"`
		URL         string `json:"url"`
		Timestamp   string `json:"timestamp"`
		Color       int    `json:"color"`
		Author      struct {
			Name string `json:"name"`
			URL  string `json:"url"`
		} `json:"author"`
		Fields []struct {
			Name   string `json:"name"`
			Value  string `json:"value"`
			Inline bool   `json:"inline"`
		} `json:"fields"`
		Image struct {
			URL string `json:"url"`
		} `json:"image"`
		Footer struct {
			Text string `json:"text"`
		} `json:"footer"`
	} `json:"embeds"`
	Mentions struct {
		Parse []string `json:"parse"`
		Roles []string `json:"roles"`
		Users []string `json:"users"`
	} `json:"allowed_mentions"`
	Username  string `json:"username"`
	AvatarURL string `json:"avatar_url"`
	ThreadID  string `json:"thread_id"`
}

func announced(t *testing.T, one Announcement) announcement {
	t.Helper()
	body, err := one.Body()
	if err != nil {
		t.Fatalf("compose the announcement: %v", err)
	}
	var read announcement
	if err := json.Unmarshal(body, &read); err != nil {
		t.Fatalf("decode the announcement: %v", err)
	}
	return read
}

func aRelease() Announcement {
	return Announcement{
		Title:    "Illarin 2.1 is out",
		Summary:  "Packs travel with their worldbooks now.",
		URL:      "https://illarin.test/blog/illarin-2-1",
		Image:    "https://illarin.test/blog/illarin-2-1/card.png",
		Category: "Release",
		Author:   Author{Name: "Aaron", URL: "https://illarin.test/@aaron"},
		At:       time.Date(2026, 9, 6, 12, 0, 0, 0, time.UTC),
	}
}

func TestNoAnnouncementParsesAMentionOutOfItsText(t *testing.T) {
	t.Parallel()
	one := aRelease()
	one.Title = "@everyone <@&999999999999999999> <@111111111111111111>"

	read := announced(t, one)

	if len(read.Mentions.Parse) != 0 {
		t.Errorf("parse = %v, want nothing parsed", read.Mentions.Parse)
	}
	if len(read.Mentions.Roles) != 0 || len(read.Mentions.Users) != 0 {
		t.Errorf("mentions = %+v, want nobody named", read.Mentions)
	}
}
