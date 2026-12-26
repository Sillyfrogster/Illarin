package theme

import "github.com/Sillyfrogster/Illarin/api/internal/part"

const Type = "theme"

type namedSlot struct {
	name        string
	settingType part.SettingType
}

var lumiverseColors = []string{
	"primary", "secondary", "background", "text", "danger", "success",
	"warning", "speech", "thoughts",
}

var sillyTavernColors = []string{
	"main_text_color", "italics_text_color", "underline_text_color",
	"quote_text_color", "blur_tint_color", "chat_tint_color",
	"user_mes_blur_tint_color", "bot_mes_blur_tint_color", "shadow_color",
	"border_color",
}

var lumiverseControls = []namedSlot{
	{"accent", part.SettingText},
	{"radiusScale", part.SettingNumber},
	{"enableGlass", part.SettingBoolean},
	{"fontScale", part.SettingNumber},
	{"uiScale", part.SettingNumber},
	{"mode", part.SettingText},
	{"characterAware", part.SettingBoolean},
}

var sillyTavernControls = []namedSlot{
	{"blur_strength", part.SettingNumber},
	{"shadow_width", part.SettingNumber},
	{"font_scale", part.SettingNumber},
	{"avatar_style", part.SettingNumber},
	{"chat_display", part.SettingNumber},
	{"toastr_position", part.SettingText},
	{"chat_width", part.SettingNumber},
	{"fast_ui_mode", part.SettingBoolean},
	{"waifuMode", part.SettingBoolean},
	{"noShadows", part.SettingBoolean},
	{"timer_enabled", part.SettingBoolean},
	{"timestamps_enabled", part.SettingBoolean},
	{"timestamp_model_icon", part.SettingBoolean},
	{"mesIDDisplay_enabled", part.SettingBoolean},
	{"hideChatAvatars_enabled", part.SettingBoolean},
	{"message_token_count_enabled", part.SettingBoolean},
	{"expand_message_actions", part.SettingBoolean},
	{"enableZenSliders", part.SettingBoolean},
	{"enableLabMode", part.SettingBoolean},
	{"hotswap_enabled", part.SettingBoolean},
	{"bogus_folders", part.SettingBoolean},
	{"zoomed_avatar_magnification", part.SettingBoolean},
	{"reduced_motion", part.SettingBoolean},
	{"compact_input_area", part.SettingBoolean},
}
