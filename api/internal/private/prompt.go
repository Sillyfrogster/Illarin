package private

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrPolicyRequired = errors.New("choose at least one allowed app before making a prompt private")

func ImportPromptFragments(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	blocks []block.Block,
	carried map[uuid.UUID]string,
	imports []format.PrivatePrompt,
	initialApps []string,
) error {
	owners := make(map[uuid.UUID]bool, len(imports))
	for _, holder := range blocks {
		for _, element := range holder.Elements {
			list, ok := element.Content.(block.PromptList)
			if !ok {
				continue
			}
			for _, fragment := range list.Fragments {
				if fragment.Private && fragment.Text == "" {
					owners[fragment.ID] = true
				}
			}
		}
	}
	if len(owners) != len(imports) {
		return format.MalformedInput(errors.New(
			"private prompt metadata does not match the imported prompt fragments",
		))
	}

	apps, err := policy(ctx, tx, workID, nil)
	if err != nil {
		return err
	}
	if len(apps) == 0 {
		apps, err = policy(ctx, tx, workID, &initialApps)
		if err != nil {
			return err
		}
		if len(apps) == 0 {
			return ErrPolicyRequired
		}
		for _, app := range apps {
			if _, err := tx.Exec(ctx, `
				insert into private_prompt_apps (work_id, app) values ($1, $2)
			`, workID, app); err != nil {
				return fmt.Errorf("save imported allowed apps: %w", err)
			}
		}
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
		 where version_id = working_of($1) and source_key = $2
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

// AllowsFormat says whether any of the apps keeps private prompts private in the format
func AllowsFormat(reg *format.Registry, apps []string, formatID string) bool {
	return slices.ContainsFunc(apps, func(app string) bool {
		return slices.Contains(reg.PrivatePromptFormats(app), formatID)
	})
}

// EligibleApps lists the apps that keep private prompts private in one of the offered formats
func EligibleApps(reg *format.Registry, offered []string) []string {
	apps := []string{}
	for _, app := range format.Apps() {
		if slices.ContainsFunc(offered, func(formatID string) bool {
			return AllowsFormat(reg, []string{app.ID}, formatID)
		}) {
			apps = append(apps, app.ID)
		}
	}
	return apps
}

func HasPromptFragments(blocks []block.Block) bool {
	for _, holder := range blocks {
		for _, element := range holder.Elements {
			list, ok := element.Content.(block.PromptList)
			if !ok {
				continue
			}
			for _, fragment := range list.Fragments {
				if fragment.Private {
					return true
				}
			}
		}
	}
	return false
}

// KeepsPrompts says whether a work has private prompts, published or not
func KeepsPrompts(ctx context.Context, q db.DBTX, workID uuid.UUID) (bool, error) {
	var keeps bool
	if err := q.QueryRow(ctx, `
		select exists (select from work_private_prompts where version_id in (working_of($1), shown_of($1)))
	`, workID).Scan(&keeps); err != nil {
		return false, fmt.Errorf("read whether a work has private prompts: %w", err)
	}
	return keeps, nil
}

func SyncPromptFragments(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	blocks []block.Block,
	allowedApps *[]string,
) error {
	privateValues := make(map[uuid.UUID]promptValue)
	for blockIndex := range blocks {
		for elementIndex := range blocks[blockIndex].Elements {
			element := &blocks[blockIndex].Elements[elementIndex]
			list, ok := element.Content.(block.PromptList)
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
				privateValues[fragment.ID] = promptValue{text: fragment.Text}
				fragment.Text = ""
			}
			element.Content = list
		}
	}

	if len(privateValues) == 0 {
		if _, err := tx.Exec(ctx, `delete from work_private_prompts where version_id = draft_of($1)`, workID); err != nil {
			return fmt.Errorf("remove private prompts: %w", err)
		}
		if _, err := tx.Exec(ctx, `delete from private_prompt_apps where work_id = $1`, workID); err != nil {
			return fmt.Errorf("remove allowed apps: %w", err)
		}
		return nil
	}

	apps, err := policy(ctx, tx, workID, allowedApps)
	if err != nil {
		return err
	}
	if len(apps) == 0 {
		return ErrPolicyRequired
	}
	if allowedApps != nil {
		if _, err := tx.Exec(ctx, `delete from private_prompt_apps where work_id = $1`, workID); err != nil {
			return fmt.Errorf("replace allowed apps: %w", err)
		}
		for _, app := range apps {
			if _, err := tx.Exec(ctx, `insert into private_prompt_apps (work_id, app) values ($1, $2)`, workID, app); err != nil {
				return fmt.Errorf("save allowed apps: %w", err)
			}
		}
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

func policy(ctx context.Context, tx pgx.Tx, workID uuid.UUID, supplied *[]string) ([]string, error) {
	if supplied != nil {
		seen := map[string]bool{}
		apps := make([]string, 0, len(*supplied))
		for _, app := range *supplied {
			if seen[app] {
				return nil, fmt.Errorf("%q is listed twice", app)
			}
			seen[app] = true
			apps = append(apps, app)
		}
		return apps, nil
	}
	rows, err := tx.Query(ctx, `select app from private_prompt_apps where work_id = $1 order by app`, workID)
	if err != nil {
		return nil, fmt.Errorf("read allowed apps: %w", err)
	}
	defer rows.Close()
	var apps []string
	for rows.Next() {
		var app string
		if err := rows.Scan(&app); err != nil {
			return nil, err
		}
		apps = append(apps, app)
	}
	return apps, rows.Err()
}

// RestorePrompts puts the text of a version's private prompts back into its blocks
func RestorePrompts(ctx context.Context, q db.DBTX, versionID uuid.UUID, blocks []block.Block) error {
	return restorePrompts(ctx, q, "$1", versionID, blocks)
}

func RestoreWorkingPrompts(ctx context.Context, q db.DBTX, workID uuid.UUID, blocks []block.Block) error {
	return restorePrompts(ctx, q, "working_of($1)", workID, blocks)
}

func restorePrompts(ctx context.Context, q db.DBTX, find string, of uuid.UUID, blocks []block.Block) error {
	rows, err := q.Query(ctx, `select prompt_id, text from work_private_prompts where version_id = `+find, of)
	if err != nil {
		return fmt.Errorf("read private prompts: %w", err)
	}
	texts := map[uuid.UUID]string{}
	var id uuid.UUID
	var text string
	if _, err := pgx.ForEachRow(rows, []any{&id, &text}, func() error {
		texts[id] = text
		return nil
	}); err != nil {
		return fmt.Errorf("read private prompts: %w", err)
	}
	var missing error
	forEachFragment(blocks, func(fragment *block.PromptFragment) {
		if !fragment.Private {
			return
		}
		held, found := texts[fragment.ID]
		if !found {
			missing = fmt.Errorf("private prompt %s has no text", fragment.ID)
		}
		fragment.Text = held
	})
	return missing
}

func Apps(ctx context.Context, q db.DBTX, workID uuid.UUID) ([]string, error) {
	rows, err := q.Query(ctx, `select app from private_prompt_apps where work_id = $1 order by app`, workID)
	if err != nil {
		return nil, fmt.Errorf("read allowed apps: %w", err)
	}
	defer rows.Close()
	apps := []string{}
	for rows.Next() {
		var app string
		if err := rows.Scan(&app); err != nil {
			return nil, err
		}
		apps = append(apps, app)
	}
	return apps, rows.Err()
}

// MatchApps gives a work apps to open its private prompts, or none when it has no such prompts
func MatchApps(ctx context.Context, tx pgx.Tx, workID uuid.UUID, eligible []string) error {
	if _, err := tx.Exec(ctx, `
		with held as (select exists (select from work_private_prompts where version_id = working_of($1)) as prompts),
		removed as (delete from private_prompt_apps where work_id = $1 and not (select prompts from held))
		insert into private_prompt_apps (work_id, app)
		select $1, app from unnest($2::text[]) app
		 where (select prompts from held) and not exists (select from private_prompt_apps where work_id = $1)
	`, workID, eligible); err != nil {
		return fmt.Errorf("match the allowed apps to the private prompts: %w", err)
	}
	return nil
}

func promptIDs(values map[uuid.UUID]promptValue) []uuid.UUID {
	result := make([]uuid.UUID, 0, len(values))
	for id := range values {
		result = append(result, id)
	}
	return result
}
