package private

import (
	"context"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func ImportPromptFragments(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	parts []part.Part,
	carried map[uuid.UUID]string,
	imports []format.PrivatePrompt,
) error {
	owners := make(map[uuid.UUID]bool, len(imports))
	for _, element := range parts {
		list, ok := element.Content.(part.PromptList)
		if !ok {
			continue
		}
		for _, fragment := range list.Fragments {
			if fragment.Private && fragment.Text == "" {
				owners[fragment.ID] = true
			}
		}
	}
	if len(owners) != len(imports) {
		return format.MalformedInput(errors.New(
			"private prompt metadata does not match the imported prompt fragments",
		))
	}

	values := make(map[uuid.UUID]promptValue, len(imports))
	for _, imported := range imports {
		if !owners[imported.FragmentID] {
			return format.MalformedInput(errors.New(
				"private prompt metadata does not identify an imported prompt fragment",
			))
		}
		text := imported.Text
		if imported.ReuseExisting {
			held, err := heldPromptText(ctx, tx, workID, carried, imported)
			if err != nil {
				return err
			}
			text = held
		}
		values[imported.FragmentID] = promptValue{
			text: text, sourceKey: imported.SourceKey, replaceSourceKey: true,
		}
	}
	return replacePromptPayloads(ctx, tx, workID, values)
}

// UnfillablePrompts names the private fragments this work holds no wording for.
func UnfillablePrompts(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	carried map[uuid.UUID]string,
	imports []format.PrivatePrompt,
) ([]uuid.UUID, error) {
	missing := make([]uuid.UUID, 0)
	for _, imported := range imports {
		if !imported.ReuseExisting {
			continue
		}
		if _, err := heldPromptText(ctx, tx, workID, carried, imported); err != nil {
			if _, classified := format.FailureOf(err); !classified {
				return nil, err
			}
			missing = append(missing, imported.FragmentID)
		}
	}
	return missing, nil
}

// heldPromptText finds the text a placeholder stands in for, private or still public.
func heldPromptText(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	carried map[uuid.UUID]string,
	imported format.PrivatePrompt,
) (string, error) {
	if imported.SourceKey == "" {
		return "", format.MalformedInput(errors.New(
			"a reusable private prompt needs a source key",
		))
	}
	text, held, err := promptTextBySourceKey(ctx, tx, workID, imported.SourceKey)
	if err != nil {
		return "", err
	}
	if held {
		return text, nil
	}
	if public, found := carried[imported.FragmentID]; found {
		return public, nil
	}
	return "", format.MalformedInput(fmt.Errorf(
		"this file leaves out the text of private prompt %q, and nothing here holds it",
		imported.SourceKey,
	))
}

func promptTextBySourceKey(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	sourceKey string,
) (string, bool, error) {
	rows, err := tx.Query(ctx, `
		select text from work_private_prompts
		 where version_id = working_of($1) and coalesce(source_key, prompt_id::text) = $2
		 for update
	`, workID, sourceKey)
	if err != nil {
		return "", false, fmt.Errorf("read existing private prompt: %w", err)
	}
	texts, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return "", false, fmt.Errorf("read existing private prompt: %w", err)
	}
	if len(texts) > 1 {
		return "", false, format.MalformedInput(fmt.Errorf(
			"private prompt key %q stands for more than one saved value", sourceKey,
		))
	}
	if len(texts) == 0 {
		return "", false, nil
	}
	return texts[0], true, nil
}

func HasPromptFragments(parts []part.Part) bool {
	for _, element := range parts {
		list, ok := element.Content.(part.PromptList)
		if !ok {
			continue
		}
		for _, fragment := range list.Fragments {
			if fragment.Private {
				return true
			}
		}
	}
	return false
}

func KeepsPrompts(ctx context.Context, q db.DBTX, workID uuid.UUID) (bool, error) {
	var keeps bool
	if err := q.QueryRow(ctx, `
		select exists (select from work_private_prompts where version_id = shown_of($1))
	`, workID).Scan(&keeps); err != nil {
		return false, fmt.Errorf("read whether a work has private prompts: %w", err)
	}
	return keeps, nil
}

// a kept upload outlives the private mark on its prompts
func UploadsHoldPrompts(ctx context.Context, q db.DBTX, workID uuid.UUID) (bool, error) {
	var hold bool
	if err := q.QueryRow(ctx, `
		select exists (
			select from work_private_prompts secret join work_versions version on version.id = secret.version_id
			 where version.work_id = $1 and (version.number is not null or version.id = shown_of($1)))
	`, workID).Scan(&hold); err != nil {
		return false, fmt.Errorf("read whether a work ever had private prompts: %w", err)
	}
	return hold, nil
}

func SyncPromptFragments(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	parts []part.Part,
) error {
	privateValues := make(map[uuid.UUID]promptValue)
	for index := range parts {
		element := &parts[index]
		list, ok := element.Content.(part.PromptList)
		if !ok {
			continue
		}
		for itemIndex := range list.Fragments {
			fragment := &list.Fragments[itemIndex]
			if !fragment.Private {
				continue
			}
			if fragment.Marker != "" {
				return fmt.Errorf("a prompt marker cannot be private")
			}
			privateValues[fragment.ID] = promptValue{text: fragment.Text, sourceKey: fragment.PrivateKey}
			fragment.Text = ""
		}
		element.Content = list
	}

	if len(privateValues) == 0 {
		if _, err := tx.Exec(ctx, `delete from work_private_prompts where version_id = draft_of($1)`, workID); err != nil {
			return fmt.Errorf("remove private prompts: %w", err)
		}
		return nil
	}

	return replacePromptPayloads(ctx, tx, workID, privateValues)
}

type promptValue struct {
	text             string
	sourceKey        string
	replaceSourceKey bool
}

func replacePromptPayloads(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	values map[uuid.UUID]promptValue,
) error {
	for id, value := range values {
		var sourceKey *string
		if value.sourceKey != "" {
			sourceKey = &value.sourceKey
		}
		if _, err := tx.Exec(ctx, `
			insert into work_private_prompts (version_id, prompt_id, text, source_key)
			values (draft_of($1), $2, $3, $4)
			on conflict (version_id, prompt_id) do update
			set text = excluded.text,
				source_key = case when $5 then excluded.source_key else work_private_prompts.source_key end
		`, workID, id, value.text, sourceKey, value.replaceSourceKey); err != nil {
			return fmt.Errorf("save private prompt: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `
		delete from work_private_prompts where version_id = draft_of($1) and prompt_id <> all($2::uuid[])
	`, workID, promptIDs(values)); err != nil {
		return fmt.Errorf("remove prompts made public: %w", err)
	}
	return nil
}

// RestorePrompts puts the text of a version's private prompts back into its parts
func RestorePrompts(ctx context.Context, q db.DBTX, versionID uuid.UUID, parts []part.Part) error {
	return restorePrompts(ctx, q, "$1", versionID, parts)
}

func RestoreWorkingPrompts(ctx context.Context, q db.DBTX, workID uuid.UUID, parts []part.Part) error {
	return restorePrompts(ctx, q, "working_of($1)", workID, parts)
}

func restorePrompts(ctx context.Context, q db.DBTX, find string, of uuid.UUID, parts []part.Part) error {
	rows, err := q.Query(ctx, `
		select prompt_id, text, coalesce(source_key, prompt_id::text)
		  from work_private_prompts where version_id = `+find, of)
	if err != nil {
		return fmt.Errorf("read private prompts: %w", err)
	}
	texts := map[uuid.UUID]promptValue{}
	var id uuid.UUID
	var text, key string
	if _, err := pgx.ForEachRow(rows, []any{&id, &text, &key}, func() error {
		texts[id] = promptValue{text: text, sourceKey: key}
		return nil
	}); err != nil {
		return fmt.Errorf("read private prompts: %w", err)
	}
	var missing error
	forEachFragment(parts, func(fragment *part.PromptFragment) {
		if !fragment.Private {
			return
		}
		held, found := texts[fragment.ID]
		if !found {
			missing = fmt.Errorf("private prompt %s has no text", fragment.ID)
		}
		fragment.Text, fragment.PrivateKey = held.text, held.sourceKey
	})
	return missing
}

func promptIDs(values map[uuid.UUID]promptValue) []uuid.UUID {
	result := make([]uuid.UUID, 0, len(values))
	for id := range values {
		result = append(result, id)
	}
	return result
}
