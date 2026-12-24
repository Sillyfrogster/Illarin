package staff_test

import (
	"net/http"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
)

func TestErasingAWorkTakesItsFilesEverywhereAndKeepsThemOut(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	helper := stack.moderator(t)
	reader := stack.member(t, "reader@example.com", "moon.reader")
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	picture := apitest.PNG(t, 40, 40)
	send := func(request *http.Request, session *http.Cookie) int {
		t.Helper()
		return apitest.Send(t, stack.router, apitest.Authorized(request, session)).Code
	}
	if code := send(apitest.MediaUploadRequest(t, workID, "gallery", picture), stack.owner); code >= 300 {
		t.Fatalf("add a picture = %d", code)
	}
	if code := send(apitest.AvatarUploadRequest(t, picture), reader); code >= 300 {
		t.Fatalf("use the same picture on a profile = %d", code)
	}
	if _, err := stack.pool.Exec(t.Context(), `
		with file as (
			insert into work_original_files (id, work_id, number, media_type, format)
			values (gen_random_uuid(), $1, 99, 'image/png', 'example') returning id, work_id
		), upload as (
			insert into upload_operations (id, owner_id, filename, status, work_id)
			select gen_random_uuid(), $2, 'old.png', 'success', work_id from file
		)
		insert into download_records (work_id, original_file_id, format, access, visibility)
		select work_id, id, 'example', 'public', 'listed' from file
	`, workID, stack.ownerID); err != nil {
		t.Fatal(err)
	}

	path := "/v1/staff/works/" + workID
	var name string
	if err := stack.pool.QueryRow(t.Context(), `select name from work_public.works where id = $1`, workID).Scan(&name); err != nil {
		t.Fatal(err)
	}
	right := `{"name":"` + name + `","reason":"A court order."}`
	stack.act(t, stack.admin, http.MethodDelete, path, right, http.StatusNotFound)
	stack.act(t, stack.admin, http.MethodPut, "/v1/works/"+workID+"/takedown", `{"reason":"A claim."}`, http.StatusNoContent)
	stack.act(t, helper, http.MethodDelete, path, right, http.StatusForbidden)
	stack.act(t, stack.admin, http.MethodDelete, path, `{"name":"Someone else","reason":"A court order."}`, http.StatusBadRequest)
	shared := apitest.DecodeResponse[[]staff.SharedFile](t, stack.get(t, helper, path+"/shared", http.StatusOK))
	if len(shared) != 1 || shared[0].Kind != "profile" || shared[0].ID != "moon.reader" {
		t.Fatalf("also used in %+v", shared)
	}

	stack.act(t, stack.admin, http.MethodDelete, path, right, http.StatusNoContent)
	stack.get(t, stack.admin, "/v1/works/"+workID, http.StatusNotFound)
	var works, files, avatars int
	if err := stack.pool.QueryRow(t.Context(), `
		select (select count(*) from works), (select count(*) from blobs), (select count(*) from profile_media)
	`).Scan(&works, &files, &avatars); err != nil || works+files+avatars != 0 {
		t.Fatalf("left %d works, %d files and %d profile pictures (%v)", works, files, avatars, err)
	}
	if code := send(apitest.AvatarUploadRequest(t, picture), reader); code < 400 || code >= 500 {
		t.Fatalf("uploading an erased picture again = %d, want it refused", code)
	}
	if told := stack.told(t, ownerHandle); told != "work_erased" {
		t.Fatalf("the creator was told %q", told)
	}
	entries := apitest.DecodeResponse[staff.Record](t, stack.get(t, stack.admin, "/v1/staff/record", http.StatusOK)).Entries
	if entries[0].Action != staff.ActionEraseWork || entries[0].WorkName != name || entries[0].WorkID != nil {
		t.Fatalf("record = %+v", entries[0])
	}
}
