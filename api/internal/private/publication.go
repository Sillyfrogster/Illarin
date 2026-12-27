package private

import (
	"context"
	"fmt"
	"sort"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// PrepareRestoration keeps private every prompt that is private now or was when the version was made
func PrepareRestoration(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	versionID uuid.UUID,
	parts []part.Part,
) error {
	if err := RestorePrompts(ctx, tx, versionID, parts); err != nil {
		return err
	}
	current, err := promptsIn(ctx, tx, workID)
	if err != nil {
		return err
	}
	forEachFragment(parts, func(fragment *part.PromptFragment) {
		fragment.Private = fragment.Private || current[fragment.ID].isPrivate
	})
	return SyncPromptFragments(ctx, tx, workID, parts)
}

func PromptsMadePublic(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	parts []part.Part,
) ([]string, error) {
	rows, err := q.Query(ctx, `
		select prompt_id from work_private_prompts where version_id = draft_of($1)
	`, workID)
	if err != nil {
		return nil, fmt.Errorf("read private prompts: %w", err)
	}
	defer rows.Close()
	isPrivate := map[uuid.UUID]bool{}
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("read a private prompt: %w", err)
		}
		isPrivate[id] = true
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read private prompts: %w", err)
	}
	exposed := []string{}
	forEachFragment(parts, func(fragment *part.PromptFragment) {
		if isPrivate[fragment.ID] && !fragment.Private {
			exposed = append(exposed, PromptName(*fragment))
		}
	})
	return exposed, nil
}

func PromptName(fragment part.PromptFragment) string {
	if fragment.Name != "" {
		return fragment.Name
	}
	return "Untitled prompt"
}

// ReplacementMakesPublic names the private prompts a replacement would make public.
func ReplacementMakesPublic(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	parts []part.Part,
	identities map[uuid.UUID]string,
	imports []format.PrivatePrompt,
) ([]string, error) {
	current, err := promptsIn(ctx, q, workID)
	if err != nil {
		return nil, err
	}
	isPrivate := map[uuid.UUID]bool{}
	byIdentity := map[string]uuid.UUID{}
	duplicate := map[string]bool{}
	forEachFragment(parts, func(fragment *part.PromptFragment) {
		isPrivate[fragment.ID] = fragment.Private
		if identity := identities[fragment.ID]; identity != "" {
			if _, found := byIdentity[identity]; found {
				duplicate[identity] = true
			}
			byIdentity[identity] = fragment.ID
		}
	})
	oldIdentities := map[string]bool{}
	for id := range current {
		if identity := identities[id]; identity != "" {
			if oldIdentities[identity] {
				duplicate[identity] = true
			}
			oldIdentities[identity] = true
		}
	}
	keys := map[string]bool{}
	for _, imported := range imports {
		if isPrivate[imported.FragmentID] && imported.SourceKey != "" {
			keys[imported.SourceKey] = true
		}
	}
	rows, err := q.Query(ctx, `
		select prompt_id, coalesce(source_key, prompt_id::text) from work_private_prompts where version_id = draft_of($1)
	`, workID)
	if err != nil {
		return nil, fmt.Errorf("read the replacement's private prompts: %w", err)
	}
	defer rows.Close()
	exposed := []string{}
	for rows.Next() {
		var id uuid.UUID
		var key string
		if err := rows.Scan(&id, &key); err != nil {
			return nil, err
		}
		identity := identities[id]
		matched := identity != "" && !duplicate[identity] && isPrivate[byIdentity[identity]]
		if isPrivate[id] || matched || keys[key] {
			continue
		}
		name := current[id].name
		if name == "" {
			name = "Untitled prompt"
		}
		exposed = append(exposed, name)
	}
	sort.Strings(exposed)
	return exposed, rows.Err()
}

type promptState struct {
	isPrivate bool
	name      string
}

func promptsIn(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
) (map[uuid.UUID]promptState, error) {
	parts, err := part.ReadWorking(ctx, q, workID)
	if err != nil {
		return nil, fmt.Errorf("read private prompts: %w", err)
	}
	found := map[uuid.UUID]promptState{}
	forEachFragment(parts, func(fragment *part.PromptFragment) {
		found[fragment.ID] = promptState{isPrivate: fragment.Private, name: PromptName(*fragment)}
	})
	return found, nil
}

func forEachFragment(parts []part.Part, visit func(*part.PromptFragment)) {
	for index := range parts {
		element := &parts[index]
		list, ok := element.Content.(part.PromptList)
		if !ok {
			continue
		}
		for fragmentIndex := range list.Fragments {
			visit(&list.Fragments[fragmentIndex])
		}
		element.Content = list
	}
}

type ExposureRefusal struct {
	Prompts []string
}

func (refusal ExposureRefusal) Error() string {
	return "making a private prompt public needs an explicit confirmation"
}
