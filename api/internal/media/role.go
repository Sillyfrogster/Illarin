package media

type Role string

const (
	Avatar           Role = "avatar"
	Expression       Role = "expression"
	Gallery          Role = "gallery"
	AvatarAlt        Role = "avatar_alt"
	PerspectiveLayer Role = "perspective_layer"
	PackItem         Role = "pack_item"
	// Notes is a picture placed among a work's written notes, which no file carries inside it
	Notes        Role = "notes"
	DisplayCover Role = "display_cover"
)

func (role Role) Valid() bool {
	switch role {
	case Avatar, Expression, Gallery, AvatarAlt, PerspectiveLayer, PackItem, Notes, DisplayCover:
		return true
	default:
		return false
	}
}
