package part

import "slices"

type Requirement struct {
	ID     string
	Label  string
	Detail string
	Role   Role
	Or     []Role
}

type Check struct {
	Requirement
	Met bool
}

var contentFloors = map[string][]Requirement{
	"character": {
		{
			ID:     "description",
			Label:  "Description",
			Detail: "Write the description this character is built on.",
			Role:   RoleDescription,
		},
		{
			ID:     "greetings",
			Label:  "Greeting",
			Detail: "Write at least one opening message.",
			Role:   RoleGreetings,
		},
	},
	"lorebook": {
		{
			ID:     "entries",
			Label:  "Entry",
			Detail: "Write at least one entry.",
			Role:   RoleLorebookEntries,
		},
	},
	"preset": {
		{
			ID:     "prompt_fragments",
			Label:  "Prompt fragment",
			Detail: "Write at least one prompt fragment.",
			Role:   RolePromptFragments,
		},
	},
	"theme": {
		{
			ID:     "palette",
			Label:  "Colors or styles",
			Detail: "Add at least one color, setting or stylesheet.",
			Role:   RoleThemeTokens,
			Or:     []Role{RoleThemeControls, RoleStylesheets},
		},
	},
	"pack": {
		{
			ID:     "items",
			Label:  "Item",
			Detail: "Add at least one item to the pack.",
			Role:   RolePackItems,
		},
	},
	"extension": {
		{
			ID:     "archive",
			Label:  "Archive",
			Detail: "Upload the extension's archive.",
			Role:   RoleExtensionDetails,
		},
	},
}

func ContentFloor(workType string, parts []Part) []Check {
	requirements := contentFloors[workType]
	checks := make([]Check, 0, len(requirements))
	for _, requirement := range requirements {
		met := slices.ContainsFunc(append([]Role{requirement.Role}, requirement.Or...), func(role Role) bool {
			at := indexOf(parts, role)
			return at >= 0 && parts[at].Content != nil && !parts[at].Content.Empty()
		})
		checks = append(checks, Check{Requirement: requirement, Met: met})
	}
	return checks
}

func RequiredRoles(workType string) []Role {
	requirements := contentFloors[workType]
	roles := make([]Role, 0, len(requirements))
	for _, requirement := range requirements {
		roles = append(roles, requirement.Role)
	}
	return roles
}
