package theme

import "github.com/Sillyfrogster/Illarin/api/internal/block"

const Type = "theme"

type namedSlot struct {
	name        string
	settingType block.SettingType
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
	{"accent", block.SettingText},
	{"radiusScale", block.SettingNumber},
	{"enableGlass", block.SettingBoolean},
	{"fontScale", block.SettingNumber},
	{"uiScale", block.SettingNumber},
	{"mode", block.SettingText},
	{"characterAware", block.SettingBoolean},
}

var sillyTavernControls = []namedSlot{
	{"blur_strength", block.SettingNumber},
	{"shadow_width", block.SettingNumber},
	{"font_scale", block.SettingNumber},
	{"avatar_style", block.SettingNumber},
	{"chat_display", block.SettingNumber},
	{"toastr_position", block.SettingText},
	{"chat_width", block.SettingNumber},
	{"fast_ui_mode", block.SettingBoolean},
	{"waifuMode", block.SettingBoolean},
	{"noShadows", block.SettingBoolean},
	{"timer_enabled", block.SettingBoolean},
	{"timestamps_enabled", block.SettingBoolean},
	{"timestamp_model_icon", block.SettingBoolean},
	{"mesIDDisplay_enabled", block.SettingBoolean},
	{"hideChatAvatars_enabled", block.SettingBoolean},
	{"message_token_count_enabled", block.SettingBoolean},
	{"expand_message_actions", block.SettingBoolean},
	{"enableZenSliders", block.SettingBoolean},
	{"enableLabMode", block.SettingBoolean},
	{"hotswap_enabled", block.SettingBoolean},
	{"bogus_folders", block.SettingBoolean},
	{"zoomed_avatar_magnification", block.SettingBoolean},
	{"reduced_motion", block.SettingBoolean},
	{"compact_input_area", block.SettingBoolean},
}
