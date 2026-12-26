package preset

import "github.com/Sillyfrogster/Illarin/api/internal/part"

type App string

const (
	SillyTavern App = "sillytavern"
	Lumiverse   App = "lumiverse"
)

type slot struct {
	name        string
	settingType part.SettingType
}

type namedSlots struct {
	samplers   []slot
	completion []slot
	advanced   []slot
	nudges     []string
}

var slotsByApp = map[App]namedSlots{
	SillyTavern: {
		samplers: []slot{
			{"temperature", part.SettingNumber},
			{"top_p", part.SettingNumber},
			{"top_k", part.SettingNumber},
			{"top_a", part.SettingNumber},
			{"min_p", part.SettingNumber},
			{"repetition_penalty", part.SettingNumber},
			{"frequency_penalty", part.SettingNumber},
			{"presence_penalty", part.SettingNumber},
			{"openai_max_context", part.SettingNumber},
			{"openai_max_tokens", part.SettingNumber},
		},
		completion: []slot{
			{"stream_openai", part.SettingBoolean},
			{"use_sysprompt", part.SettingBoolean},
			{"squash_system_messages", part.SettingBoolean},
			{"names_behavior", part.SettingNumber},
			{"assistant_prefill", part.SettingText},
			{"assistant_impersonation", part.SettingText},
			{"continue_prefill", part.SettingBoolean},
			{"continue_postfix", part.SettingText},
			{"function_calling", part.SettingBoolean},
			{"enable_web_search", part.SettingBoolean},
			{"media_inlining", part.SettingBoolean},
			{"inline_image_quality", part.SettingText},
			{"show_thoughts", part.SettingBoolean},
			{"reasoning_effort", part.SettingText},
			{"verbosity", part.SettingText},
			{"request_images", part.SettingBoolean},
			{"request_image_aspect_ratio", part.SettingText},
			{"request_image_resolution", part.SettingText},
		},
		advanced: []slot{
			{"seed", part.SettingNumber},
			{"n", part.SettingNumber},
			{"max_context_unlocked", part.SettingBoolean},
			{"bias_preset_selected", part.SettingText},
		},
		nudges: []string{
			"impersonation_prompt",
			"new_chat_prompt",
			"new_group_chat_prompt",
			"new_example_chat_prompt",
			"continue_nudge_prompt",
			"group_nudge_prompt",
			"send_if_empty",
			"wi_format",
			"scenario_format",
			"personality_format",
		},
	},
	Lumiverse: {
		samplers: []slot{
			{"temperature", part.SettingNumber},
			{"topP", part.SettingNumber},
			{"topK", part.SettingNumber},
			{"minP", part.SettingNumber},
			{"maxTokens", part.SettingNumber},
			{"contextSize", part.SettingNumber},
			{"frequencyPenalty", part.SettingNumber},
			{"presencePenalty", part.SettingNumber},
			{"repetitionPenalty", part.SettingNumber},
			{"streaming", part.SettingBoolean},
			{"enabled", part.SettingBoolean},
		},
		completion: []slot{
			{"useSystemPrompt", part.SettingBoolean},
			{"squashSystemMessages", part.SettingBoolean},
			{"namesBehavior", part.SettingNumber},
			{"assistantPrefill", part.SettingText},
			{"assistantImpersonation", part.SettingText},
			{"reasoningPrefill", part.SettingText},
			{"continuePrefill", part.SettingBoolean},
			{"continuePostfix", part.SettingText},
			{"enableFunctionCalling", part.SettingBoolean},
			{"enableWebSearch", part.SettingBoolean},
			{"sendInlineMedia", part.SettingBoolean},
			{"includeUsage", part.SettingBoolean},
		},
		advanced: []slot{
			{"seed", part.SettingNumber},
			{"customStopStrings", part.SettingStrings},
			{"collapseMessages", part.SettingBoolean},
			{"trimIncompleteWords", part.SettingBoolean},
		},
		nudges: []string{
			"newChatPrompt",
			"newGroupChatPrompt",
			"continueNudge",
			"groupNudge",
			"impersonationPrompt",
			"sendIfEmpty",
			"emptySendNudge",
		},
	},
}
