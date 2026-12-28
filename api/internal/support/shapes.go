package support

type NameStyle string

const (
	NameStylePlain  NameStyle = "plain"
	NameStyleViolet NameStyle = "violet"
	NameStyleDusk   NameStyle = "dusk"
	NameStyleRose   NameStyle = "rose"
	NameStyleEmber  NameStyle = "ember"
	NameStyleGold   NameStyle = "gold"
	NameStyleMint   NameStyle = "mint"
	NameStyleFrost  NameStyle = "frost"
	NameStyleSilver NameStyle = "silver"
)

type SiteColor string

const (
	SiteColorViolet SiteColor = "violet"
	SiteColorIndigo SiteColor = "indigo"
	SiteColorBlue   SiteColor = "blue"
	SiteColorSky    SiteColor = "sky"
	SiteColorTeal   SiteColor = "teal"
	SiteColorGreen  SiteColor = "green"
	SiteColorOlive  SiteColor = "olive"
	SiteColorAmber  SiteColor = "amber"
	SiteColorOrange SiteColor = "orange"
	SiteColorRed    SiteColor = "red"
	SiteColorRose   SiteColor = "rose"
	SiteColorOrchid SiteColor = "orchid"
)

type Standing struct {
	Active    bool      `json:"active"`
	Months    int       `json:"months"`
	NameStyle NameStyle `json:"nameStyle"`
}

type PatreonStanding string

const (
	PatreonStandingNone     PatreonStanding = "none"
	PatreonStandingPaying   PatreonStanding = "paying"
	PatreonStandingDeclined PatreonStanding = "declined"
	PatreonStandingStopped  PatreonStanding = "stopped"
)

type OwnSupport struct {
	Standing  `tstype:",extends"`
	Named     bool            `json:"named"`
	SiteColor SiteColor       `json:"siteColor"`
	Patreon   PatreonStanding `json:"patreon"`
}

type SaveSupportRequest struct {
	NameStyle NameStyle `json:"nameStyle"`
	Named     bool      `json:"named"`
	SiteColor SiteColor `json:"siteColor"`
}

// Ahead counts the later months already paid for
type Bill struct {
	Month    string `json:"month"`
	Cents    int    `json:"cents"`
	CameIn   int    `json:"cameIn"`
	LeftOver int    `json:"leftOver"`
	Ahead    int    `json:"ahead"`
}

type Supporter struct {
	Handle    string    `json:"handle"`
	Months    int       `json:"months"`
	NameStyle NameStyle `json:"nameStyle"`
}

type Supporters struct {
	Bill    Bill        `json:"bill"`
	People  []Supporter `json:"people"`
	Unnamed int         `json:"unnamed"`
}
