package staff

import (
	"time"

	"github.com/google/uuid"
)

type RequestAbout string

const (
	RequestAboutPicture   RequestAbout = "picture"
	RequestAboutCopyright RequestAbout = "copyright"
)

type RequestForm struct {
	About    RequestAbout `json:"about"`
	Links    []string     `json:"links"`
	What     string       `json:"what"`
	WhatLink string       `json:"whatLink"`
	ForWhom  string       `json:"forWhom"`
	Name     string       `json:"name"`
	Email    string       `json:"email"`
	Address  string       `json:"address"`
	Phone    string       `json:"phone"`
	Faith    bool         `json:"faith"`
	Truth    bool         `json:"truth"`
	Signed   string       `json:"signed"`
}

type SentRequest struct {
	Number int    `json:"number"`
	Key    string `json:"key"`
}

type RequestSender struct {
	Name    string `json:"name"`
	Email   string `json:"email"`
	Address string `json:"address"`
	Phone   string `json:"phone"`
}

type PlaceState string

const (
	PlaceStateWaiting  PlaceState = "waiting"
	PlaceStateUp       PlaceState = "up"
	PlaceStateDown     PlaceState = "down"
	PlaceStateDisputed PlaceState = "disputed"
	PlaceStateCourt    PlaceState = "court"
	PlaceStateBack     PlaceState = "back"
	PlaceStateFinal    PlaceState = "final"
)

type PlaceWork struct {
	ID      uuid.UUID `json:"id"`
	Name    string    `json:"name"`
	Type    string    `json:"type" tstype:"WorkDetailType"`
	Cover   string    `json:"cover,omitempty"`
	Creator string    `json:"creator"`
	Adult   bool      `json:"adult"`
}

type Dispute struct {
	Name    string    `json:"name"`
	Address string    `json:"address"`
	Phone   string    `json:"phone"`
	At      time.Time `json:"at"`
	Until   time.Time `json:"until"`
}

type CourtCase struct {
	Name   string    `json:"name"`
	Number string    `json:"number"`
	At     time.Time `json:"at"`
}

// a page that is neither a work nor a profile has only its link
type Place struct {
	Link    string     `json:"link"`
	State   PlaceState `json:"state"`
	Profile string     `json:"profile,omitempty"`
	Work    *PlaceWork `json:"work,omitempty"`
	Dispute *Dispute   `json:"dispute,omitempty"`
	Court   *CourtCase `json:"court,omitempty"`
}

type FoundPlace struct {
	Place *Place `json:"place,omitempty"`
}

// its sender never learns who on staff decided
type TakedownRequest struct {
	Number      int           `json:"number"`
	About       RequestAbout  `json:"about"`
	What        string        `json:"what"`
	WhatLink    string        `json:"whatLink"`
	ForWhom     string        `json:"forWhom"`
	Sender      RequestSender `json:"sender"`
	Places      []Place       `json:"places"`
	SentAt      time.Time     `json:"sentAt"`
	CompleteAt  *time.Time    `json:"completeAt,omitempty"`
	Asked       *CaseNote     `json:"asked,omitempty"`
	Added       string        `json:"added,omitempty"`
	Settled     *CaseNote     `json:"settled,omitempty"`
	WithdrawnAt *time.Time    `json:"withdrawnAt,omitempty"`
}

// claims holds the upheld claims of each creator by handle
type StaffRequest struct {
	TakedownRequest `tstype:",extends"`
	Passed          *CaseNote      `json:"passed,omitempty"`
	Claims          map[string]int `json:"claims"`
}

type StaffRequests struct {
	Requests []StaffRequest `json:"requests"`
}

type AnswerRequest struct {
	Words string `json:"words"`
}

type CourtRequest struct {
	Link   string `json:"link"`
	Name   string `json:"name"`
	Number string `json:"number"`
}

type TakeDownRequest struct {
	Links []string `json:"links"`
}

type RefuseRequest struct {
	Reason string `json:"reason"`
	Others bool   `json:"others"`
}

type CourtDecision struct {
	Link  string `json:"link"`
	Found bool   `json:"found"`
}

type Claim struct {
	Request  int        `json:"request"`
	Claimant string     `json:"claimant"`
	What     string     `json:"what"`
	WhatLink string     `json:"whatLink"`
	State    PlaceState `json:"state"`
	Until    *time.Time `json:"until,omitempty"`
	Count    int        `json:"count"`
}

type DisputeForm struct {
	Request int    `json:"request"`
	Name    string `json:"name"`
	Address string `json:"address"`
	Phone   string `json:"phone"`
	Mistake bool   `json:"mistake"`
	Court   bool   `json:"court"`
	Signed  string `json:"signed"`
}
