package image

import "github.com/google/uuid"

type MediaRole string

const (
	MediaRoleAvatar           MediaRole = "avatar"
	MediaRoleAvatarAlt        MediaRole = "avatar_alt"
	MediaRoleDisplayCover     MediaRole = "display_cover"
	MediaRoleExpression       MediaRole = "expression"
	MediaRoleGallery          MediaRole = "gallery"
	MediaRoleNotes            MediaRole = "notes"
	MediaRolePackItem         MediaRole = "pack_item"
	MediaRolePerspectiveLayer MediaRole = "perspective_layer"
)

type CopyPictureRequest struct {
	Address string `json:"address"`
}

type MediaList struct {
	Items []Media `json:"items"`
}

type GetImageSizeParams struct {
	Expires   *string `json:"expires,omitempty"`
	Signature *string `json:"signature,omitempty"`
}

type Media struct {
	WorkId           uuid.UUID `json:"workId"`
	ImageSizeVersion int       `json:"imageSizeVersion"`
	Height           int       `json:"height"`
	Id               uuid.UUID `json:"id"`
	Role             MediaRole `json:"role"`
	Width            int       `json:"width"`
}
