package upload

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// how much of their wording two greetings share before they count as one that was reworded
const sameGreeting = 0.5

type listedItem map[string]any

// keepIDs gives what a replacement file still holds the ids that the page and links use
func keepIDs(ctx context.Context, tx pgx.Tx, workID uuid.UUID, existing []part.Part, prepared preparedUpload) (preparedUpload, error) {
	kept, err := keptPictures(ctx, tx, workID, prepared)
	if err != nil {
		return preparedUpload{}, err
	}
	held, err := readSourceIdentities(ctx, tx, workID)
	if err != nil {
		return preparedUpload{}, err
	}
	settled := invertSourceIdentities(held)
	sameSource := make(map[string]string)
	for arriving, identity := range sourceIdentities(prepared.Remainder) {
		if id, known := settled[identity]; known {
			sameSource[arriving.String()] = id.String()
		}
	}
	before, err := listsByRole(existing)
	if err != nil {
		return preparedUpload{}, err
	}
	after, err := listsByRole(prepared.Parts)
	if err != nil {
		return preparedUpload{}, err
	}
	for list, arriving := range after {
		pairItems(list.name, before[list], arriving, sameSource, kept)
	}
	paired, err := withIDs(prepared, kept)
	if err != nil {
		return preparedUpload{}, err
	}
	keepPictureDetails(existing, paired.Parts)
	return keepUnreadPictures(ctx, tx, existing, paired)
}

// most files hold no names for their pictures
func keepPictureDetails(existing, arriving []part.Part) {
	held := make(map[uuid.UUID]part.ImageItem)
	for _, one := range existing {
		if set, ok := one.Content.(part.ImageSet); ok {
			for _, image := range set.Images {
				held[image.MediaID] = image
			}
		}
	}
	for _, one := range arriving {
		set, _ := one.Content.(part.ImageSet)
		for at := range set.Images {
			image := &set.Images[at]
			was, had := held[image.MediaID]
			if !had {
				continue
			}
			image.ID, image.OmitFromDownloads = was.ID, was.OmitFromDownloads
			if image.Name == "" {
				image.Name = was.Name
			}
		}
	}
}

// pairItems never matches prompts by name or wording, since a prompt stays private by its id
func pairItems(list string, before, arriving []listedItem, sameSource, kept map[string]string) {
	pairBy(before, arriving, kept, listedItem.id, listedItem.id)
	pairBy(before, arriving, kept, listedItem.id, func(item listedItem) string { return sameSource[item.id()] })
	pairBy(before, arriving, kept, listedItem.whole, listedItem.whole)
	if list == "fragments" {
		return
	}
	pairBy(before, arriving, kept, listedItem.name, listedItem.name)
	pairBy(before, arriving, kept, listedItem.text, listedItem.text)
	if list == "texts" {
		pairReworded(before, arriving, kept)
	}
}

// pairBy gives each unpaired item the id of the first free one before it with the same key
func pairBy(before, arriving []listedItem, kept map[string]string, was, is func(listedItem) string) {
	free := make(map[string][]string)
	for _, item := range unclaimed(before, kept) {
		if key := was(item); key != "" {
			free[key] = append(free[key], item.id())
		}
	}
	for _, item := range arriving {
		key := is(item)
		if _, paired := kept[item.id()]; paired || key == "" || len(free[key]) == 0 {
			continue
		}
		kept[item.id()], free[key] = free[key][0], free[key][1:]
	}
}

func pairReworded(before, arriving []listedItem, kept map[string]string) {
	for _, item := range arriving {
		if _, paired := kept[item.id()]; paired {
			continue
		}
		best, closest := sameGreeting, ""
		for _, old := range unclaimed(before, kept) {
			if shared := sharedWording(old.text(), item.text()); shared >= best {
				best, closest = shared, old.id()
			}
		}
		if closest != "" {
			kept[item.id()] = closest
		}
	}
}

func unclaimed(before []listedItem, kept map[string]string) []listedItem {
	claimed := make(map[string]bool, len(kept))
	for _, id := range kept {
		claimed[id] = true
	}
	free := make([]listedItem, 0, len(before))
	for _, item := range before {
		if !claimed[item.id()] {
			free = append(free, item)
		}
	}
	return free
}

func sharedWording(before, after string) float64 {
	words := make(map[string]bool)
	for _, word := range strings.Fields(before) {
		words[word] = true
	}
	total, shared := len(words), 0
	seen := make(map[string]bool)
	for _, word := range strings.Fields(after) {
		if seen[word] {
			continue
		}
		seen[word] = true
		if words[word] {
			shared++
		}
	}
	if total+len(seen) == 0 {
		return 0
	}
	return 2 * float64(shared) / float64(total+len(seen))
}

func (item listedItem) id() string {
	id, _ := item["id"].(string)
	return id
}

func (item listedItem) name() string {
	for _, field := range []string{"name", "lumiaName"} {
		if name, _ := item[field].(string); name != "" {
			return name
		}
	}
	if keys, _ := item["keys"].([]any); len(keys) > 0 {
		return fmt.Sprint(keys...)
	}
	return ""
}

func (item listedItem) text() string {
	text, _ := item["text"].(string)
	return text
}

// whole is everything an item says, and nothing for a private prompt, whose text is kept elsewhere
func (item listedItem) whole() string {
	if item["private"] == true {
		return ""
	}
	said := make(map[string]any, len(item))
	for field, value := range item {
		if field != "id" && field != "groupId" && field != "fragmentId" {
			said[field] = value
		}
	}
	written, err := json.Marshal(said)
	if err != nil {
		return ""
	}
	return string(written)
}

type itemList struct {
	role part.Role
	name string
}

func listsByRole(parts []part.Part) (map[itemList][]listedItem, error) {
	found := make(map[itemList][]listedItem)
	for _, element := range parts {
		if element.Content == nil {
			continue
		}
		if list, ok := element.Content.(part.RecordList); ok {
			element.Content = part.RecordList{Schema: list.Schema, Records: list.Records}
		}
		written, err := element.ContentJSON()
		if err != nil {
			return nil, fmt.Errorf("read the items of a part: %w", err)
		}
		var fields map[string]json.RawMessage
		if json.Unmarshal(written, &fields) != nil {
			continue
		}
		for name, field := range fields {
			var items []listedItem
			if !bytes.HasPrefix(field, []byte("[")) || json.Unmarshal(field, &items) != nil {
				continue
			}
			for _, item := range items {
				if item.id() != "" {
					list := itemList{role: element.Role, name: name}
					found[list] = append(found[list], item)
				}
			}
		}
	}
	return found, nil
}

// keptPictures pairs the pictures in a file with the same pictures already on the work
func keptPictures(ctx context.Context, tx pgx.Tx, workID uuid.UUID, prepared preparedUpload) (map[string]string, error) {
	rows, err := tx.Query(ctx, `
		select media.id, media.blob_id, media.role
		  from work_media media join work_version_media kept on kept.media_id = media.id
		 where kept.version_id = working_of($1) and media.blob_id is not null
		 order by media.created_at, media.id
	`, workID)
	if err != nil {
		return nil, fmt.Errorf("list the pictures a work has: %w", err)
	}
	defer rows.Close()
	held := make(map[string][]uuid.UUID)
	for rows.Next() {
		var id, blob uuid.UUID
		var role string
		if err := rows.Scan(&id, &blob, &role); err != nil {
			return nil, fmt.Errorf("read a picture a work has: %w", err)
		}
		held[role+blob.String()] = append(held[role+blob.String()], id)
	}
	kept := make(map[string]string)
	for _, media := range prepared.Media {
		key := string(media.Role) + media.BlobID.String()
		if same := held[key]; len(same) > 0 {
			kept[media.ID.String()], held[key] = same[0].String(), same[1:]
		}
	}
	return kept, rows.Err()
}

func withIDs(prepared preparedUpload, kept map[string]string) (preparedUpload, error) {
	swaps := make([]string, 0, len(kept)*2)
	for arriving, id := range kept {
		if arriving != id {
			swaps = append(swaps, arriving, id)
		}
	}
	if len(swaps) == 0 {
		return prepared, nil
	}
	swap := strings.NewReplacer(swaps...)
	written, err := json.Marshal(prepared)
	if err != nil {
		return preparedUpload{}, fmt.Errorf("write out a replacement: %w", err)
	}
	var settled preparedUpload
	if err := json.Unmarshal([]byte(swap.Replace(string(written))), &settled); err != nil {
		return preparedUpload{}, fmt.Errorf("read back a replacement: %w", err)
	}
	for index := range settled.Remainder {
		payload := &settled.Remainder[index].Payload
		*payload = []byte(swap.Replace(string(*payload)))
	}
	return settled, nil
}
