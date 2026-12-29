package upload

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/style"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

var (
	errUploadLeaseLost = errors.New("upload lease lost")
	errWrongType       = errors.New("the original file resolves to a different type")
)

func (s *Service) RunUploadWorkers(ctx context.Context, count int, report func(error)) {
	var workers sync.WaitGroup
	workers.Add(count)
	for range count {
		go func() {
			defer workers.Done()
			s.runUploadWorker(ctx, report)
		}()
	}
	workers.Wait()
}

func (s *Service) runUploadWorker(ctx context.Context, report func(error)) {
	for {
		processed, err := s.ProcessNextUpload(ctx)
		if err != nil {
			if errors.Is(err, context.Canceled) {
				return
			}
			if report != nil {
				report(err)
			}
		}
		if err == nil && processed {
			continue
		}
		timer := time.NewTimer(250 * time.Millisecond)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

type uploadJob struct {
	ID         uuid.UUID
	OwnerID    uuid.UUID
	BlobID     uuid.UUID
	LeaseToken uuid.UUID
	Filename   string
	Name       *string
	Blurb      *string
	Tags       []string
	IsNSFW     *bool
	Visibility work.Visibility
	ByteSize   int64
	Attempts   int
	Target     *originalFileTarget
}

type originalFileTarget struct {
	Version int64
	WorkID  uuid.UUID
	Type    string
}

type preparedUpload struct {
	WorkID         uuid.UUID
	Type           string
	Format         string
	Name           string
	Blurb          string
	Tags           []string
	IsNSFW         *bool
	Visibility     work.Visibility
	Parts          []part.Part
	SuppliedRoles  []part.Role
	Header         format.Header
	Remainder      []format.Remainder
	PrivatePrompts []format.PrivatePrompt
	Media          []work.PreparedMedia
	Files          []work.KeptFile
	Sections       []work.AddedText
	HiddenSections []string
	CreatedAt      *time.Time
	MediaType      string
}

type preparedImport struct {
	Parsed         format.Parsed
	Parts          []part.Part
	SuppliedRoles  []part.Role
	Media          []work.PreparedMedia
	Sections       []work.AddedText
	HiddenSections []string
	MediaType      string
}

func (s *Service) readImport(
	ctx context.Context,
	inspected format.Inspection,
	expectedType string,
) (preparedImport, error) {
	resolution, matched, err := s.reg.Resolve(inspected)
	if err != nil {
		return preparedImport{}, err
	}
	if !matched {
		return preparedImport{}, format.ErrUnsupportedFormat
	}

	declaration := resolution.Module.Declaration()
	payload, ok := resolution.Match.Payload(inspected)
	if !ok {
		return preparedImport{}, format.ErrInvalidMatch
	}
	payloadBytes := payload.ByteSize
	if payloadBytes == 0 {
		if encoded, marshalErr := json.Marshal(payload.Root); marshalErr == nil {
			payloadBytes = int64(len(encoded))
		}
	}
	if declaration.Limits.PayloadBytes > 0 && payloadBytes > int64(declaration.Limits.PayloadBytes) {
		return preparedImport{}, format.LimitExceeded(fmt.Errorf(
			"%s reads payloads up to %d bytes; this payload has %d bytes%s",
			resolution.Module.ID(), declaration.Limits.PayloadBytes, payloadBytes,
			heaviestNamespace(payload, declaration),
		))
	}

	if files := len(inspected.ZIPEntries); declaration.Limits.ArchiveFiles > 0 && files > declaration.Limits.ArchiveFiles {
		return preparedImport{}, format.LimitExceeded(fmt.Errorf(
			"the archive holds %d files, and one may hold %d", files, declaration.Limits.ArchiveFiles,
		))
	}

	if limit := declaration.Limits.ArchiveBytes; limit > 0 && unpackedBytes(inspected) > limit {
		return preparedImport{}, format.LimitExceeded(fmt.Errorf(
			"the archive unpacks to more than %d MB", limit>>20,
		))
	}

	parsed, err := resolution.Module.Parse(ctx, inspected, resolution.Match)
	if err != nil {
		if _, classified := format.FailureOf(err); classified {
			return preparedImport{}, err
		}
		return preparedImport{}, format.MalformedInput(err)
	}
	if parsed.Type != declaration.Type {
		return preparedImport{}, format.InternalFailure(fmt.Errorf(
			"module %q parsed type %q instead of declared type %q",
			resolution.Module.ID(), parsed.Type, declaration.Type,
		))
	}
	if parsed.Format != declaration.ID {
		return preparedImport{}, format.InternalFailure(fmt.Errorf(
			"module %q parsed format %q instead of its declared identity",
			resolution.Module.ID(), parsed.Format,
		))
	}
	if expectedType != "" && parsed.Type != expectedType {
		return preparedImport{}, errWrongType
	}
	if _, ok := part.Definitions(parsed.Type); !ok {
		return preparedImport{}, format.ErrUnsupportedFormat
	}

	extracted, unopened, err := s.works.PrepareExtractedMedia(ctx, inspected, parsed.Media)
	if err != nil {
		return preparedImport{}, err
	}
	if parsed.Format == character.CharX {
		kept, err := character.KeepPictures(ctx, inspected, unopened)
		if err != nil {
			return preparedImport{}, err
		}
		parsed.Remainder = append(parsed.Remainder, kept...)
	}
	supplied := append(slices.Clone(parsed.Parts), work.PartsForExtractedMedia(extracted)...)
	if err := part.ValidateContentLimits(supplied); err != nil {
		return preparedImport{}, format.LimitExceeded(err)
	}
	parts, err := part.Place(parsed.Type, supplied)
	if err != nil {
		return preparedImport{}, fmt.Errorf("place imported content: %w", err)
	}
	mediaType := inspected.InlineMediaType()
	if mediaType == "" {
		mediaType = "application/octet-stream"
	}
	return preparedImport{
		Parsed: parsed, Parts: parts, SuppliedRoles: suppliedRoles(supplied), Media: extracted, MediaType: mediaType,
	}, nil
}

func unpackedBytes(file format.Inspection) uint64 {
	var total uint64
	for _, entry := range file.ZIPEntries {
		total += entry.UncompressedSize
	}
	return total
}

func heaviestNamespace(payload format.Payload, declaration format.Declaration) string {
	container := payload.Root
	for _, part := range declaration.Preservation.Container {
		raw, present := container[part]
		if !present {
			return ""
		}
		var next map[string]json.RawMessage
		if json.Unmarshal(raw, &next) != nil {
			return ""
		}
		container = next
	}
	heaviest, size := "", 0
	for _, namespace := range slices.Sorted(maps.Keys(container)) {
		if held := len(container[namespace]); held > size {
			heaviest, size = namespace, held
		}
	}
	if heaviest == "" {
		return ""
	}
	return fmt.Sprintf(". The largest part of it is the %s data, at %d bytes", heaviest, size)
}

// refusal words why a file was refused as a sentence for its creator
func refusal(err error) string {
	message := err.Error()
	if _, cause, ok := format.Explain(err); ok {
		message = cause
	}
	first, size := utf8.DecodeRuneInString(message)
	message = string(unicode.ToUpper(first)) + message[size:]
	if !strings.HasSuffix(message, ".") {
		message += "."
	}
	return message
}

const pastStorageCap = "Your account does not have enough storage left for this file."

func (s *Service) renewLease(ctx context.Context, job uploadJob) {
	ticker := time.NewTicker(s.settings.LeaseDuration / 3)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_, _ = s.pool.Exec(ctx, `
				update upload_operations set lease_expires_at = $3
				 where id = $1 and lease_token = $2 and status = 'processing'
			`, job.ID, job.LeaseToken, s.now().Add(s.settings.LeaseDuration))
		}
	}
}

func (s *Service) ProcessNextUpload(ctx context.Context) (bool, error) {
	job, ok, err := s.leaseNextUpload(ctx)
	if err != nil || !ok {
		return ok, err
	}
	working, stopRenewing := context.WithCancel(ctx)
	defer stopRenewing()
	go s.renewLease(working, job)

	inspected, err := format.InspectWithLimits(
		ctx, s.store, job.BlobID, job.ByteSize, job.Filename, s.settings.ProbeLimits,
	)
	if err != nil {
		if violation := (format.ArchiveViolation{}); errors.As(err, &violation) {
			return true, s.finishUploadFailure(ctx, job, format.FailureSafetyViolation,
				"The file breaks an archive safety rule: "+violation.Rule+".")
		}
		if errors.Is(err, format.ErrSafetyViolation) {
			return true, s.finishUploadFailure(ctx, job, format.FailureSafetyViolation)
		}
		if errors.Is(err, format.ErrMalformedInput) {
			return true, s.finishUploadFailure(ctx, job, format.FailureMalformedInput)
		}
		return true, s.finishUploadFailure(ctx, job, format.FailureInternal)
	}
	allowed, err := s.works.StorageCap(ctx, s.pool, job.OwnerID)
	if err != nil {
		return true, s.finishUploadFailure(ctx, job, format.FailureInternal)
	}
	if unpackedBytes(inspected) > uint64(allowed) {
		return true, s.finishUploadFailure(ctx, job, format.FailureLimitExceeded, pastStorageCap)
	}
	expectedType := ""
	if job.Target != nil {
		expectedType = job.Target.Type
	}
	read, err := s.readImport(ctx, inspected, expectedType)
	if err != nil {
		if err == format.ErrUnsupportedFormat {
			return true, s.finishUploadFailure(ctx, job, format.FailureUnsupportedFormat)
		}
		reason := work.MediaUploadFailure(err)
		if errors.Is(err, errWrongType) {
			reason = format.FailureWrongType
		}
		if errors.Is(err, format.ErrUnsupportedFormat) {
			reason = format.FailureUnsupportedFormat
		}
		if classified, ok := format.FailureOf(err); ok {
			reason = classified
		}
		return true, s.finishUploadFailure(ctx, job, reason, refusal(err))
	}
	if job.Target == nil {
		if read, err = s.seedFromReadme(ctx, inspected, read); err != nil {
			return true, s.finishUploadFailure(ctx, job, format.FailureInternal)
		}
	}
	if read, err = s.copyLinkedPictures(ctx, job.OwnerID, read); err != nil {
		return true, s.finishUploadFailure(ctx, job, format.FailureInternal)
	}

	prepared, err := s.prepareUpload(ctx, job, read)
	if errors.Is(err, errWrongType) {
		return true, s.finishUploadFailure(ctx, job, format.FailureWrongType)
	}
	if err != nil {
		return true, s.finishUploadFailure(ctx, job, format.FailureInternal)
	}
	finish := s.finalizeUpload
	if job.Target != nil {
		finish = s.stageReplacement
	}
	if err := finish(ctx, job, prepared); err != nil {
		if errors.Is(err, errUploadLeaseLost) {
			return true, nil
		}
		var conflict *work.VersionConflict
		if errors.As(err, &conflict) || errors.Is(err, work.ErrVersionRequired) {
			return true, s.failUpload(ctx, job, "drafted_changes_conflict", "This work changed while the file was being read. Look at the changes again before you accept it.")
		}
		if errors.Is(err, work.ErrWorkFrozen) || errors.Is(err, work.ErrNotFound) {
			return true, s.failUpload(ctx, job, "work_unavailable", "This work is no longer available for changes.")
		}
		if errors.Is(err, work.ErrStorageCap) {
			return true, s.finishUploadFailure(
				ctx, job, format.FailureLimitExceeded, pastStorageCap,
			)
		}
		if classified, why, ok := format.Explain(err); ok {
			return true, s.finishUploadFailure(ctx, job, classified, why)
		}
		return true, s.finishUploadFailure(ctx, job, format.FailureInternal)
	}
	return true, nil
}

func suppliedRoles(parts []part.Part) []part.Role {
	roles := make([]part.Role, 0, len(parts))
	for _, element := range parts {
		roles = append(roles, element.Role)
	}
	return roles
}

func (s *Service) leaseNextUpload(ctx context.Context) (uploadJob, bool, error) {
	now := s.now()
	leaseToken := uuid.New()
	leaseExpires := now.Add(s.settings.LeaseDuration)
	row := s.pool.QueryRow(ctx, `
		with candidate as (
			select id
			  from upload_operations
			 where available_at <= $1
			   and (status = 'pending'
			        or (status = 'processing' and lease_expires_at <= $1))
			 order by available_at, created_at
			 for update skip locked
			 limit 1
		)
		update upload_operations operation
		   set status = 'processing',
		       attempts = attempts + 1,
		       lease_token = $2,
		       lease_expires_at = $3,
		       updated_at = $1
		  from candidate
		 where operation.id = candidate.id
		returning operation.id, operation.owner_id, operation.blob_id,
		          operation.filename, operation.name, operation.blurb,
		          operation.tags, operation.is_nsfw, operation.visibility,
		          operation.attempts,
		          (select byte_size from blobs where id = operation.blob_id),
		          operation.target_work_id,
		          (select type from works where id = operation.target_work_id), coalesce(operation.candidate_version, 0)
	`, now, leaseToken, leaseExpires)

	var job uploadJob
	var name, blurb, targetType pgtype.Text
	var isNSFW pgtype.Bool
	var targetWorkID pgtype.UUID
	var candidateVersion int64
	err := row.Scan(
		&job.ID, &job.OwnerID, &job.BlobID, &job.Filename, &name, &blurb,
		&job.Tags, &isNSFW, &job.Visibility, &job.Attempts, &job.ByteSize,
		&targetWorkID, &targetType, &candidateVersion,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return uploadJob{}, false, nil
	}
	if err != nil {
		return uploadJob{}, false, fmt.Errorf("lease upload: %w", err)
	}
	job.LeaseToken = leaseToken
	if targetWorkID.Valid {
		if !targetType.Valid {
			return uploadJob{}, false, fmt.Errorf("upload %s targets a missing work", job.ID)
		}
		job.Target = &originalFileTarget{
			WorkID: uuidFromPgtype(targetWorkID), Type: targetType.String, Version: candidateVersion,
		}
	}
	job.Name = textToPointer(name)
	job.Blurb = textToPointer(blurb)
	if isNSFW.Valid {
		job.IsNSFW = &isNSFW.Bool
	}
	return job, true, nil
}

// nameFromFile names a work whose file carries no name: "harbor_lore.json" becomes "harbor lore"
func nameFromFile(filename string) string {
	stem := strings.TrimSuffix(filepath.Base(filename), filepath.Ext(filename))
	words := strings.Join(strings.Fields(strings.NewReplacer("_", " ", "-", " ").Replace(stem)), " ")
	if runes := []rune(words); len(runes) > page.MaxNameRunes {
		words = string(runes[:page.MaxNameRunes])
	}
	return words
}

func (s *Service) prepareUpload(ctx context.Context, job uploadJob, read preparedImport) (preparedUpload, error) {
	parsed := read.Parsed
	workType := parsed.Type
	if workType == "" {
		return preparedUpload{}, errors.New("matched format did not declare a type")
	}
	if job.Target != nil && workType != job.Target.Type {
		return preparedUpload{}, errWrongType
	}

	name := parsed.Header.Name
	if job.Name != nil {
		name = *job.Name
	}
	if strings.TrimSpace(name) == "" && job.Target == nil {
		name = nameFromFile(job.Filename)
	}
	blurb := parsed.Header.Blurb
	if job.Blurb != nil {
		blurb = *job.Blurb
	}
	tags := parsed.Tags
	if job.Tags != nil {
		tags = job.Tags
	}
	if tags == nil {
		tags = []string{}
	}
	isNSFW := parsed.IsNSFW
	if job.IsNSFW != nil {
		isNSFW = job.IsNSFW
	}
	workID := uuid.New()
	if job.Target != nil {
		workID = job.Target.WorkID
	}
	files, err := s.works.TakeFiles(ctx, workID, read.Parts)
	if err != nil {
		return preparedUpload{}, err
	}
	return preparedUpload{
		WorkID: workID, Type: workType, Format: parsed.Format,
		Parts: read.Parts, SuppliedRoles: read.SuppliedRoles, Files: files,
		Media: read.Media, MediaType: read.MediaType,
		Sections: read.Sections, HiddenSections: read.HiddenSections,
		Name: name, Blurb: blurb, Tags: tags, IsNSFW: isNSFW,
		Visibility:     job.Visibility,
		Header:         parsed.Header,
		Remainder:      parsed.Remainder,
		PrivatePrompts: parsed.PrivatePrompts,
		CreatedAt:      parsed.CreatedAt,
	}, nil
}

func (s *Service) finishUploadFailure(
	ctx context.Context,
	job uploadJob,
	reason format.FailureReason,
	detail ...string,
) error {
	if reason == format.FailureInternal && job.Attempts < s.settings.MaxAttempts {
		return s.retryUpload(ctx, job)
	}
	message := ""
	if len(detail) > 0 {
		message = detail[0]
	}
	return s.failUpload(ctx, job, string(reason), message)
}

func (s *Service) retryUpload(ctx context.Context, job uploadJob) error {
	delay := s.settings.RetryBase
	for attempt := 1; attempt < job.Attempts; attempt++ {
		delay *= 2
	}
	now := s.now()
	result, err := s.pool.Exec(ctx, `
		update upload_operations
		   set status = 'pending', available_at = $3, lease_token = null,
		       lease_expires_at = null, updated_at = $4
		 where id = $1 and lease_token = $2 and status = 'processing'
	`, job.ID, job.LeaseToken, now.Add(delay), now)
	if err != nil {
		return fmt.Errorf("retry upload: %w", err)
	}
	if result.RowsAffected() == 0 {
		return errUploadLeaseLost
	}
	return nil
}

func (s *Service) failUpload(ctx context.Context, job uploadJob, reason, message string) error {
	now := s.now()
	result, err := s.pool.Exec(ctx, `
		update upload_operations
		   set status = 'failed', failure_reason = $3, failure_message = nullif($4, ''),
		       blob_id = null, lease_token = null, lease_expires_at = null, updated_at = $5
		 where id = $1 and lease_token = $2 and status = 'processing'
	`, job.ID, job.LeaseToken, reason, message, now)
	if err != nil {
		return fmt.Errorf("fail upload: %w", err)
	}
	if result.RowsAffected() == 0 {
		return errUploadLeaseLost
	}
	return nil
}

func (s *Service) finalizeUpload(ctx context.Context, job uploadJob, prepared preparedUpload) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin upload finalization: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := storage.LockBlobDigest(ctx, tx, job.BlobID); errors.Is(err, pgx.ErrNoRows) {
		return errUploadLeaseLost
	} else if err != nil {
		return fmt.Errorf("lock upload digest: %w", err)
	}

	var status Status
	var lease pgtype.UUID
	if err := tx.QueryRow(ctx, `
		select status, lease_token from upload_operations where id = $1 for update
	`, job.ID).Scan(&status, &lease); err != nil {
		return fmt.Errorf("lock upload finalization: %w", err)
	}
	if status == UploadSuccess {
		return nil
	}
	if status != UploadProcessing || !lease.Valid || uuidFromPgtype(lease) != job.LeaseToken {
		return errUploadLeaseLost
	}
	if err := s.works.EnsureAccountStorage(ctx, tx, job.OwnerID, uploadBlobIDs(job, prepared)); err != nil {
		return err
	}

	workID, err := s.writeUploadResult(ctx, tx, job, prepared)
	if err != nil {
		return err
	}
	result, err := tx.Exec(ctx, `
		update upload_operations
		   set status = 'success', work_id = $3, blob_id = null,
		       lease_token = null, lease_expires_at = null, updated_at = $4
		 where id = $1 and lease_token = $2 and status = 'processing'
	`, job.ID, job.LeaseToken, workID, s.now())
	if err != nil {
		return fmt.Errorf("finish upload operation: %w", err)
	}
	if result.RowsAffected() == 0 {
		return errUploadLeaseLost
	}
	if job.Target != nil {
		candidate := &work.Candidate{Version: job.Target.Version}
		if err := candidate.Commit(ctx, tx, job.Target.WorkID); err != nil {
			return err
		}
	} else if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit upload finalization: %w", err)
	}
	return nil
}

func (s *Service) importPrivatePrompts(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	parts []part.Part,
	carried map[uuid.UUID]string,
	prepared preparedUpload,
) error {
	if len(prepared.PrivatePrompts) == 0 {
		return nil
	}
	if err := private.ImportPromptFragments(
		ctx, tx, workID, parts, carried, prepared.PrivatePrompts,
	); err != nil {
		return fmt.Errorf("import private prompts: %w", err)
	}
	return nil
}

func (s *Service) writeUploadResult(
	ctx context.Context,
	tx pgx.Tx,
	job uploadJob,
	prepared preparedUpload,
) (uuid.UUID, error) {
	return s.writeUploadResultWithDecisions(ctx, tx, job, prepared, nil, false)
}

func (s *Service) writeUploadResultWithDecisions(
	ctx context.Context,
	tx pgx.Tx,
	job uploadJob,
	prepared preparedUpload,
	decisions map[string]string,
	makePromptsPublic bool,
) (uuid.UUID, error) {
	if job.Target != nil {
		candidate := &work.Candidate{Version: job.Target.Version}
		if _, err := candidate.LockDraft(ctx, tx, job.OwnerID, job.Target.WorkID); err != nil {
			return uuid.Nil, err
		}
		existing, err := part.ReadWorking(ctx, tx, job.Target.WorkID)
		if err != nil {
			return uuid.Nil, err
		}
		prepared, err := keepIDs(ctx, tx, job.Target.WorkID, existing, prepared)
		if err != nil {
			return uuid.Nil, err
		}
		carried, err := carriedPromptText(ctx, tx, job.Target.WorkID, prepared.Remainder)
		if err != nil {
			return uuid.Nil, err
		}
		parts := mergeReplacement(existing, prepared.Parts, prepared.SuppliedRoles, decisions)
		if !makePromptsPublic {
			identities, err := stableItemNames(ctx, tx, job.Target.WorkID, prepared.Remainder)
			if err != nil {
				return uuid.Nil, err
			}
			exposed, err := private.ReplacementMakesPublic(ctx, tx, job.Target.WorkID, parts, identities, prepared.PrivatePrompts)
			if err != nil {
				return uuid.Nil, err
			}
			if len(exposed) > 0 {
				return uuid.Nil, private.ExposureRefusal{Prompts: exposed}
			}
		}
		if err := s.replaceContent(ctx, tx, job, prepared, existing, parts, carried, decisions); err != nil {
			return uuid.Nil, err
		}
		return job.Target.WorkID, nil
	}
	workID, parts := prepared.WorkID, prepared.Parts
	a := work.Work{
		ID: workID, Type: prepared.Type, Format: prepared.Format,
		OriginalFormat: &prepared.Format,
		WorkVersion:    prepared.Header.WorkVersion,
		CreditedAuthor: prepared.Header.CreditedAuthor, Nickname: prepared.Header.Nickname,
		Name: prepared.Name, Blurb: prepared.Blurb, Tags: prepared.Tags,
		IsNSFW: prepared.IsNSFW, Visibility: prepared.Visibility,
		Lifecycle: work.LifecycleDraft,
	}
	if _, err := work.InsertWork(ctx, tx, a, job.OwnerID, prepared.CreatedAt); err != nil {
		return uuid.Nil, err
	}
	if err := s.works.KeepFiles(ctx, tx, workID, prepared.Files); err != nil {
		return uuid.Nil, err
	}
	if err := part.SaveDraft(ctx, tx, workID, parts); err != nil {
		return uuid.Nil, err
	}
	if err := replacePreservedData(ctx, tx, workID, prepared.Remainder); err != nil {
		return uuid.Nil, err
	}
	if err := s.importPrivatePrompts(ctx, tx, workID, parts, nil, prepared); err != nil {
		return uuid.Nil, err
	}
	if err := writeOriginalFile(ctx, tx, workID, 1, job, prepared); err != nil {
		return uuid.Nil, err
	}
	look, err := style.ForNew(ctx, tx, job.OwnerID)
	if err != nil {
		return uuid.Nil, err
	}
	if len(prepared.Sections) > 0 {
		if look, err = work.AddSections(look, prepared.Sections, prepared.HiddenSections); err != nil {
			return uuid.Nil, err
		}
	}
	if look != nil {
		if _, err := tx.Exec(ctx, `update work_versions set look = $2 where id = draft_of($1)`, workID, look); err != nil {
			return uuid.Nil, fmt.Errorf("dress the new page: %w", err)
		}
	}
	return workID, s.writeSummary(ctx, tx, workID)
}

func (s *Service) replaceContent(
	ctx context.Context,
	tx pgx.Tx,
	job uploadJob,
	prepared preparedUpload,
	existing, parts []part.Part,
	carried map[uuid.UUID]string,
	decisions map[string]string,
) error {
	if err := appendOriginalFile(ctx, tx, job, prepared); err != nil {
		return err
	}
	if err := s.works.KeepFiles(ctx, tx, job.Target.WorkID, prepared.Files); err != nil {
		return err
	}
	if err := part.SaveDraft(ctx, tx, job.Target.WorkID, parts); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		insert into work_version_media (version_id, work_id, media_id)
		select draft_of($1), $1, unnest(version_pictures(draft_of($1))) on conflict do nothing
	`, job.Target.WorkID); err != nil {
		return fmt.Errorf("keep the pictures of kept parts: %w", err)
	}
	remainder, err := retainUnrepresentableRemainder(ctx, tx, job.Target.WorkID, existing, prepared.Remainder, decisions)
	if err != nil {
		return err
	}
	if err := replacePreservedData(ctx, tx, job.Target.WorkID, remainder); err != nil {
		return err
	}
	if len(prepared.PrivatePrompts) > 0 {
		if err := s.importPrivatePrompts(ctx, tx, job.Target.WorkID, parts, carried, prepared); err != nil {
			return err
		}
	} else if err := private.SyncPromptFragments(
		ctx, tx, job.Target.WorkID, parts,
	); err != nil {
		return fmt.Errorf("reconcile private prompts: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		update work_versions
		   set original_format = $2, work_version = $3, credited_author = $4, nickname = $5
		 where id = draft_of($1)
	`, job.Target.WorkID, prepared.Format, prepared.Header.WorkVersion,
		prepared.Header.CreditedAuthor, prepared.Header.Nickname); err != nil {
		return fmt.Errorf("move work origin: %w", err)
	}
	if _, err := tx.Exec(ctx, `update works set updated_at = now() where id = $1`, job.Target.WorkID); err != nil {
		return fmt.Errorf("mark the work as changed: %w", err)
	}
	return s.writeSummary(ctx, tx, job.Target.WorkID)
}

func replacePreservedData(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	remainder []format.Remainder,
) error {
	if _, err := tx.Exec(ctx, `delete from work_kept_data where version_id = draft_of($1)`, workID); err != nil {
		return fmt.Errorf("replace preserved data: %w", err)
	}
	for _, item := range remainder {
		if item.Namespace == "" || len(item.Payload) == 0 {
			return errors.New("preserved data needs a namespace and payload")
		}
		owner := workID
		switch item.Owner {
		case format.OwnerWork:
		case format.OwnerElement, format.OwnerItem:
			if item.OwnerID == uuid.Nil {
				return fmt.Errorf("preserved %s names no %s to belong to", item.Namespace, item.Owner)
			}
			owner = item.OwnerID
		default:
			return fmt.Errorf("preserved %s belongs to %q", item.Namespace, item.Owner)
		}
		if _, err := tx.Exec(ctx, `
			insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
			values (draft_of($1), $2, $3, $4, $5)
		`, workID, string(item.Owner), owner, item.Namespace, item.Payload); err != nil {
			return fmt.Errorf("preserve %s: %w", item.Namespace, err)
		}
	}
	return nil
}

func appendOriginalFile(
	ctx context.Context,
	tx pgx.Tx,
	job uploadJob,
	prepared preparedUpload,
) error {
	var next int
	if err := tx.QueryRow(ctx, `
		select coalesce(max(number), 0) + 1 from work_original_files where work_id = $1
	`, job.Target.WorkID).Scan(&next); err != nil {
		return fmt.Errorf("number the new original file: %w", err)
	}
	return writeOriginalFile(ctx, tx, job.Target.WorkID, next, job, prepared)
}

func writeOriginalFile(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	number int,
	job uploadJob,
	prepared preparedUpload,
) error {
	_, err := work.RecordOriginalFile(ctx, tx, work.OriginalFile{
		WorkID: workID, Number: number, BlobID: job.BlobID, MediaType: prepared.MediaType,
		Format: prepared.Format, Identifier: prepared.Header.Identifier, Filename: job.Filename, Media: prepared.Media,
	})
	return err
}
