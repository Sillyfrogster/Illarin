package preset

import "github.com/Sillyfrogster/Illarin/api/internal/block"

type App string

const (
	SillyTavern App = "sillytavern"
	Lumiverse   App = "lumiverse"
)

type slot struct {
	name        string
	settingType block.SettingType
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
			{"temperature", block.SettingNumber},
			{"top_p", block.SettingNumber},
			{"top_k", block.SettingNumber},
			{"top_a", block.SettingNumber},
			{"min_p", block.SettingNumber},
			{"repetition_penalty", block.SettingNumber},
			{"frequency_penalty", block.SettingNumber},
			{"presence_penalty", block.SettingNumber},
			{"openai_max_context", block.SettingNumber},
			{"openai_max_tokens", block.SettingNumber},
		},
		completion: []slot{
			{"stream_openai", block.SettingBoolean},
			{"use_sysprompt", block.SettingBoolean},
			{"squash_system_messages", block.SettingBoolean},
			{"names_behavior", block.SettingNumber},
			{"assistant_prefill", block.SettingText},
			{"assistant_impersonation", block.SettingText},
			{"continue_prefill", block.SettingBoolean},
			{"continue_postfix", block.SettingText},
			{"function_calling", block.SettingBoolean},
			{"enable_web_search", block.SettingBoolean},
			{"media_inlining", block.SettingBoolean},
			{"inline_image_quality", block.SettingText},
			{"show_thoughts", block.SettingBoolean},
			{"reasoning_effort", block.SettingText},
			{"verbosity", block.SettingText},
			{"request_images", block.SettingBoolean},
			{"request_image_aspect_ratio", block.SettingText},
			{"request_image_resolution", block.SettingText},
		},
		advanced: []slot{
			{"seed", block.SettingNumber},
			{"n", block.SettingNumber},
			{"max_context_unlocked", block.SettingBoolean},
			{"bias_preset_selected", block.SettingText},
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
			{"temperature", block.SettingNumber},
			{"topP", block.SettingNumber},
			{"topK", block.SettingNumber},
			{"minP", block.SettingNumber},
			{"maxTokens", block.SettingNumber},
			{"contextSize", block.SettingNumber},
			{"frequencyPenalty", block.SettingNumber},
			{"presencePenalty", block.SettingNumber},
			{"repetitionPenalty", block.SettingNumber},
			{"streaming", block.SettingBoolean},
			{"enabled", block.SettingBoolean},
		},
		completion: []slot{
			{"useSystemPrompt", block.SettingBoolean},
			{"squashSystemMessages", block.SettingBoolean},
			{"namesBehavior", block.SettingNumber},
			{"assistantPrefill", block.SettingText},
			{"assistantImpersonation", block.SettingText},
			{"reasoningPrefill", block.SettingText},
			{"continuePrefill", block.SettingBoolean},
			{"continuePostfix", block.SettingText},
			{"enableFunctionCalling", block.SettingBoolean},
			{"enableWebSearch", block.SettingBoolean},
			{"sendInlineMedia", block.SettingBoolean},
			{"includeUsage", block.SettingBoolean},
		},
		advanced: []slot{
			{"seed", block.SettingNumber},
			{"customStopStrings", block.SettingStrings},
			{"collapseMessages", block.SettingBoolean},
			{"trimIncompleteWords", block.SettingBoolean},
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
