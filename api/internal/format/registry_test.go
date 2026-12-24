package format

func testReaderDeclaration(id, workType string) Declaration {
	return Declaration{
		ID: id, Type: workType, Direction: Direction{Read: true},
		Recognition: []Recognition{{
			Type: RecognitionShape, Containers: []Container{JSON},
			Required: map[string]ValueType{"payload": ValueBoolean},
		}},
		Limits:                ContentLimits{PayloadBytes: 1024, CollectionItems: 100, ItemBytes: 100},
		ConsumedKeys:          []string{"payload"},
		Preservation:          PreservationDeclaration{Body: "test"},
		TestedOriginalFormats: []string{id},
	}
}
