package upload

import (
	"context"
	"slices"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func newTestService(t *testing.T) (*Service, *pgxpool.Pool) {
	t.Helper()
	return newTestServiceWithRegistry(t, registryWithModule(t, opaqueTestModule{}))
}

func newTestServiceWithRegistry(t *testing.T, registry *format.Registry) (*Service, *pgxpool.Pool) {
	t.Helper()
	pool := testdb.Connect(t)
	blob, err := storage.NewStore(pool, t.TempDir())
	if err != nil {
		t.Fatalf("storage: %v", err)
	}
	return NewService(pool, work.NewService(pool, registry, blob), nil), pool
}

func registryWithModule(t *testing.T, module format.Module) *format.Registry {
	t.Helper()
	registry := format.NewRegistry()
	if err := registry.Register(module); err != nil {
		t.Fatalf("register module: %v", err)
	}
	return registry
}

func testReaderDeclaration(id, workType string) format.Declaration {
	return format.Declaration{
		ID: id, Type: workType, Direction: format.Direction{Read: true},
		Recognition: []format.Recognition{{
			Type: format.RecognitionShape, Containers: []format.Container{format.JSON},
			Required: map[string]format.ValueType{"payload": format.ValueBoolean},
		}},
		Limits: format.ContentLimits{
			PayloadBytes: part.MaxPayloadBytes, CollectionItems: part.MaxCollectionItems,
			ItemBytes: part.MaxItemBytes,
		},
		ConsumedKeys:          []string{"payload"},
		Preservation:          format.PreservationDeclaration{Body: "test"},
		TestedOriginalFormats: []string{id},
	}
}

type matchesFirstPayload struct{}

func (matchesFirstPayload) Match(file format.Inspection) (format.Match, bool) {
	if len(file.Payloads) == 0 {
		return format.Match{}, false
	}
	return format.CompatibilityMatch(file.Payloads[0]), true
}

type opaqueTestModule struct{}

func (opaqueTestModule) ID() string { return "test_opaque" }
func (opaqueTestModule) Declaration() format.Declaration {
	declaration := testReaderDeclaration("test_opaque", "character")
	declaration.Label = "Test format"
	declaration.Direction.Write = true
	declaration.Header = []format.HeaderField{format.HeaderName, format.HeaderWorkVersion}
	declaration.TestedOriginalFormats = append(declaration.TestedOriginalFormats, format.OriginalFormatIllarin)
	declaration.Roles = map[part.Role]format.DirectionalRoleSupport{
		part.RoleDescription: {
			Read:  format.RoleSupport{Grade: format.SupportFull},
			Write: format.RoleSupport{Grade: format.SupportFull},
		},
		part.RoleGreetings: {
			Read:  format.RoleSupport{Grade: format.SupportFull},
			Write: format.RoleSupport{Grade: format.SupportFull},
		},
	}
	return declaration
}
func (opaqueTestModule) Write(_ context.Context, written format.ExportWork) (format.MainFile, error) {
	return format.MainFile{
		Body:      []byte(written.Text(part.RoleDescription)),
		MediaType: "text/plain", Extension: ".txt",
	}, nil
}
func (opaqueTestModule) Match(file format.Inspection) (format.Match, bool) {
	return format.WholeFileCompatibilityMatch(file), true
}
func (opaqueTestModule) Parse(context.Context, format.Inspection, format.Match) (format.Parsed, error) {
	return format.Parsed{
		Type: "character", Format: "test_opaque",
		Parts: []part.Part{
			{Type: part.TypeProse, Role: part.RoleDescription, Content: part.Prose{Text: "Test description"}},
			{Type: part.TypeTextSet, Role: part.RoleGreetings, Content: part.TextSet{Texts: []part.TextItem{{ID: part.NewItemID(), Text: "Hello"}}}},
		},
	}, nil
}

type recognizedModule struct {
	matchesFirstPayload
	parsed format.Parsed
}

func (recognizedModule) ID() string { return "recognized" }
func (recognizedModule) Declaration() format.Declaration {
	return testReaderDeclaration("recognized", "character")
}
func (module recognizedModule) Parse(context.Context, format.Inspection, format.Match) (format.Parsed, error) {
	return module.parsed, nil
}

type replacingModule struct {
	matchesFirstPayload
	parsed *format.Parsed
}

func (replacingModule) ID() string { return "replacing" }
func (replacingModule) Declaration() format.Declaration {
	declaration := testReaderDeclaration("replacing", "character")
	declaration.Label = "Replacing format"
	declaration.Direction.Write = true
	declaration.Header = []format.HeaderField{format.HeaderName, format.HeaderWorkVersion}
	declaration.TestedOriginalFormats = append(declaration.TestedOriginalFormats, format.OriginalFormatIllarin)
	declaration.Roles = map[part.Role]format.DirectionalRoleSupport{
		part.RoleDescription: {
			Read:  format.RoleSupport{Grade: format.SupportFull},
			Write: format.RoleSupport{Grade: format.SupportFull},
		},
	}
	return declaration
}
func (module replacingModule) Parse(context.Context, format.Inspection, format.Match) (format.Parsed, error) {
	return *module.parsed, nil
}
func (replacingModule) Write(context.Context, format.ExportWork) (format.MainFile, error) {
	return format.MainFile{MediaType: "text/plain", Extension: ".txt"}, nil
}

func currentCandidate(t *testing.T, svc *Service, id uuid.UUID) *work.Candidate {
	t.Helper()
	var candidate work.Candidate
	if err := svc.pool.QueryRow(context.Background(), `select drafted_changes_version from works where id = $1`, id).Scan(&candidate.Version); err != nil {
		t.Fatal(err)
	}
	return &candidate
}

func proseIn(t *testing.T, parts []part.Part, role part.Role) string {
	t.Helper()
	at := slices.IndexFunc(parts, func(one part.Part) bool { return one.Role == role })
	if at < 0 {
		t.Fatalf("the work has no %s part", role)
	}
	return parts[at].Content.(part.Prose).Text
}

func works(s *Service) *page.Service {
	return page.NewService(s.pool, s.works)
}
