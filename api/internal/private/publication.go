package private

import (
	"context"
	"fmt"
	"sort"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func ApplyPublishedPolicy(ctx context.Context, q db.DBTX, workID uuid.UUID, blocks []block.Block) error {
	if err := restorePrompts(ctx, q, "shown_of($1)", workID, blocks); err != nil {
		return err
	}
	_, err := ApplyRecordedPolicy(ctx, q, workID, nil, blocks)
	return err
}

// a prompt that was published as private stays private until the change is published too
func ApplyRecordedPolicy(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	versionID *uuid.UUID,
	blocks []block.Block,
) (bool, error) {
	published, err := promptsIn(ctx, q, workID, block.ReadShown)
	if err != nil {
		return false, err
	}
	uncertain, err := markCurrentPrivacy(ctx, q, workID, versionID, blocks, published)
	if err != nil {
		return false, err
	}
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
		if fragment.Private {
			fragment.Text = ""
		}
	})
	return uncertain, nil
}

func markCurrentPrivacy(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	versionID *uuid.UUID,
	blocks []block.Block,
	published map[uuid.UUID]promptState,
) (bool, error) {
	current, err := promptsIn(ctx, q, workID, block.ReadWorking)
	if err != nil {
		return false, err
	}
	settled, standsFor, err := correspondence(ctx, q, workID, versionID)
	if err != nil {
		return false, err
	}
	recorded := map[uuid.UUID]bool{}
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
		recorded[fragment.ID] = true
	})
	isPrivate := func(id uuid.UUID) bool { return current[id].isPrivate || published[id].isPrivate }
	uncertain := false
	for id := range current {
		if isPrivate(id) && !recorded[id] && !settled[id] {
			uncertain = true
		}
	}
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
		_, matched := current[fragment.ID]
		held := isPrivate(fragment.ID)
		if stands, answered := standsFor[fragment.ID]; answered {
			matched, held = true, isPrivate(stands) || published[fragment.ID].isPrivate
		}
		fragment.Private = uncertain || held || (!matched && fragment.Private)
	})
	return uncertain, nil
}

// PrepareRestoration keeps private every prompt that is private now or was when the version was made
func PrepareRestoration(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	versionID uuid.UUID,
	blocks []block.Block,
) error {
	if err := RestorePrompts(ctx, tx, versionID, blocks); err != nil {
		return err
	}
	wasPrivate := map[uuid.UUID]bool{}
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
		wasPrivate[fragment.ID] = fragment.Private
	})
	if _, err := markCurrentPrivacy(ctx, tx, workID, &versionID, blocks, nil); err != nil {
		return err
	}
	privateValues := map[uuid.UUID]promptValue{}
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
		fragment.Private = fragment.Private || wasPrivate[fragment.ID]
		if fragment.Private {
			privateValues[fragment.ID] = promptValue{text: fragment.Text}
			fragment.Text = ""
		}
	})
	if len(privateValues) == 0 {
		_, err := tx.Exec(ctx, `delete from work_private_prompts where version_id = draft_of($1)`, workID)
		return err
	}
	return replacePromptPayloads(ctx, tx, workID, privateValues)
}

func PromptsMadePublic(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	blocks []block.Block,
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
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
		if isPrivate[fragment.ID] && !fragment.Private {
			exposed = append(exposed, PromptName(*fragment))
		}
	})
	return exposed, nil
}

func PromptName(fragment block.PromptFragment) string {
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
	blocks []block.Block,
	identities map[uuid.UUID]string,
	imports []format.PrivatePrompt,
) ([]string, error) {
	current, err := promptsIn(ctx, q, workID, block.ReadWorking)
	if err != nil {
		return nil, err
	}
	isPrivate := map[uuid.UUID]bool{}
	byIdentity := map[string]uuid.UUID{}
	duplicate := map[string]bool{}
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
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
		select prompt_id, coalesce(source_key, '') from work_private_prompts where version_id = draft_of($1)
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

func PrivatePromptNames(ctx context.Context, q db.DBTX, workID uuid.UUID) (map[uuid.UUID]string, error) {
	current, err := promptsIn(ctx, q, workID, block.ReadWorking)
	if err != nil {
		return nil, err
	}
	isPrivate := map[uuid.UUID]string{}
	for id, prompt := range current {
		if prompt.isPrivate {
			isPrivate[id] = prompt.name
		}
	}
	return isPrivate, nil
}

type promptState struct {
	isPrivate bool
	name      string
}

func promptsIn(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	read func(context.Context, db.DBTX, uuid.UUID) ([]block.Block, error),
) (map[uuid.UUID]promptState, error) {
	blocks, err := read(ctx, q, workID)
	if err != nil {
		return nil, fmt.Errorf("read private prompts: %w", err)
	}
	found := map[uuid.UUID]promptState{}
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
		found[fragment.ID] = promptState{isPrivate: fragment.Private, name: PromptName(*fragment)}
	})
	return found, nil
}

func correspondence(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	versionID *uuid.UUID,
) (map[uuid.UUID]bool, map[uuid.UUID]uuid.UUID, error) {
	rows, err := q.Query(ctx, `
		select match.current_fragment_id, match.recorded_fragment_id
		  from work_version_prompt_matches match
		  join works owner on owner.id = $1
		 where match.version_id = coalesce($2, owner.published_version_id)
	`, workID, versionID)
	if err != nil {
		return nil, nil, fmt.Errorf("read recorded prompt correspondence: %w", err)
	}
	defer rows.Close()
	settled := map[uuid.UUID]bool{}
	standsFor := map[uuid.UUID]uuid.UUID{}
	for rows.Next() {
		var current uuid.UUID
		var recorded *uuid.UUID
		if err := rows.Scan(&current, &recorded); err != nil {
			return nil, nil, fmt.Errorf("read a recorded prompt match: %w", err)
		}
		settled[current] = true
		if recorded != nil {
			standsFor[*recorded] = current
		}
	}
	return settled, standsFor, rows.Err()
}

func forEachFragment(blocks []block.Block, visit func(*block.PromptFragment)) {
	for blockIndex := range blocks {
		for elementIndex := range blocks[blockIndex].Elements {
			element := &blocks[blockIndex].Elements[elementIndex]
			list, ok := element.Content.(block.PromptList)
			if !ok {
				continue
			}
			for fragmentIndex := range list.Fragments {
				visit(&list.Fragments[fragmentIndex])
			}
			element.Content = list
		}
	}
}

type ExposureRefusal struct {
	Prompts []string
}

func (refusal ExposureRefusal) Error() string {
	return "making a private prompt public needs an explicit confirmation"
}
