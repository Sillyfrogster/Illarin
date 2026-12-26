package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type outsidePictures struct {
	pool    *pgxpool.Pool
	works   *work.Service
	library *mediaproc.Library
	read    func(ctx context.Context, address string, limit int64) ([]byte, string, error)
	site    string
	limit   int64
	offline bool

	// asked holds nil for an address that handed over no picture
	asked map[string]*copiedPicture
	// tooLong counts biographies the new addresses would push over their limit
	tooLong int
}

type copiedPicture struct {
	blob          uuid.UUID
	width, height int
}

type writing struct {
	name string
	// find gives the text's id, the id its pictures belong to, and the text
	find string
	// keep takes a picture's id, its owner, file, width and height, and the text's id
	keep string
	// save takes the text's id and the new text
	save string
	// longest is in letters, and 0 is no limit
	longest int
}

var notes = writing{
	name: "notes",
	find: `select id, work_id, creator_notes from work_versions
	        where creator_notes ~* 'https?://' order by work_id, number nulls last`,
	keep: `with kept as (
	           insert into work_media (id, work_id, role, blob_id, width, height)
	           values ($1, $2, 'notes', $3, $4, $5) on conflict (id) do nothing
	       )
	       insert into work_version_media (media_id, work_id, version_id) values ($1, $2, $6) on conflict do nothing`,
	save: `update work_versions set creator_notes = $2 where id = $1`,
}

var biographies = writing{
	name: "biographies",
	find: `select user_id, user_id, biography from public_profiles where biography ~* 'https?://' order by user_id`,
	keep: `insert into profile_media (id, user_id, blob_id, width, height)
	       select $1, $2, $3, $4, $5 from public_profiles where user_id = $6 on conflict (id) do nothing`,
	save:    `update public_profiles set biography = $2 where user_id = $1`,
	longest: account.BiographyLimit,
}

// pictureAddress matches code first, so an address shown inside it is never taken for a picture
var pictureAddress = regexp.MustCompile("(?im)^ {0,3}```[\\s\\S]*?(?:^ {0,3}```|\\z)|^ {0,3}~~~[\\s\\S]*?(?:^ {0,3}~~~|\\z)|`+[^`\n]+`+|" +
	`!\[(?:\\.|[^\[\]\n\\]|\[[^\[\]\n]*\])*\]\(\s*(?:<(https?://[^<>\n]+)>|(https?://(?:[^\s<>()]|\([^\s<>()]*\))+))|` +
	`<img\b[^>]*?\ssrc\s*=\s*(?:"(https?://[^"]+)"|'(https?://[^']+)'|(https?://[^\s"'>]+))`)

// side is how a creator floats a picture to one edge of the text
var side = regexp.MustCompile(`(?i)#(?:left|right)$`)

func (p *outsidePictures) replace(text string, with func(address string) string) string {
	var out strings.Builder
	from := 0
	for _, at := range pictureAddress.FindAllStringSubmatchIndex(text, -1) {
		group := slices.IndexFunc(at[2:], func(place int) bool { return place >= 0 })
		if group < 0 {
			continue
		}
		start, end := at[2+group], at[3+group]
		address := text[start:end]
		kept := side.FindString(address)
		address = strings.TrimSuffix(address, kept)
		if strings.HasPrefix(address, strings.TrimRight(p.site, "/")+"/media/") {
			continue
		}
		out.WriteString(text[from:start])
		out.WriteString(with(address) + kept)
		from = end
	}
	out.WriteString(text[from:])
	return out.String()
}

func (p *outsidePictures) copyAll(ctx context.Context) error {
	p.asked = map[string]*copiedPicture{}
	for _, one := range []writing{notes, biographies} {
		if err := p.copyIn(ctx, one); err != nil {
			return fmt.Errorf("copy the pictures in %s: %w", one.name, err)
		}
	}
	return nil
}

func (p *outsidePictures) copyIn(ctx context.Context, from writing) error {
	type row struct {
		ID, Owner uuid.UUID
		Text      string
	}
	found, err := p.pool.Query(ctx, from.find)
	if err != nil {
		return err
	}
	rows, err := pgx.CollectRows(found, pgx.RowToStructByPos[row])
	if err != nil {
		return err
	}
	for _, one := range rows {
		pictures := map[uuid.UUID]*copiedPicture{}
		var failed error
		text := p.replace(one.Text, func(address string) string {
			picture, err := p.fetch(ctx, address)
			if err != nil {
				failed = err
			}
			if picture == nil {
				return address
			}
			id := uuid.NewSHA1(one.Owner, []byte(address))
			pictures[id] = picture
			return p.works.ExportMediaURL(id, false)
		})
		if failed != nil {
			return failed
		}
		if len(pictures) == 0 {
			continue
		}
		if from.longest > 0 && utf8.RuneCountInString(text) > from.longest {
			p.tooLong++
			continue
		}
		if err := pgx.BeginFunc(ctx, p.pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `set local illarin.updating_page = 'on'`); err != nil {
				return err
			}
			for id, picture := range pictures {
				if _, err := tx.Exec(ctx, from.keep, id, one.Owner, picture.blob, picture.width, picture.height, one.ID); err != nil {
					return err
				}
			}
			_, err := tx.Exec(ctx, from.save, one.ID, text)
			return err
		}); err != nil {
			return err
		}
	}
	return nil
}

func (p *outsidePictures) fetch(ctx context.Context, address string) (*copiedPicture, error) {
	if picture, known := p.asked[address]; known {
		return picture, nil
	}
	p.asked[address] = nil
	if p.offline {
		return nil, nil
	}
	body, _, err := p.read(ctx, strings.ReplaceAll(address, "&amp;", "&"), p.limit)
	if err != nil {
		return nil, ctx.Err()
	}
	stored, prepared, err := p.library.Accept(ctx, bytes.NewReader(body))
	if errors.Is(err, mediaproc.ErrUnsupportedImage) || errors.Is(err, mediaproc.ErrImageTooLarge) || errors.Is(err, storage.ErrTombstoned) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("store a picture: %w", err)
	}
	p.asked[address] = &copiedPicture{blob: stored.ID, width: prepared.Width, height: prepared.Height}
	return p.asked[address], nil
}

func (p *outsidePictures) report() string {
	copied := 0
	for _, picture := range p.asked {
		if picture != nil {
			copied++
		}
	}
	said := fmt.Sprintf("Copied %d pictures from other sites. %d stay links to where they are.", copied, len(p.asked)-copied)
	if p.tooLong > 0 {
		said += fmt.Sprintf(" %d biographies had no room for the new addresses.", p.tooLong)
	}
	return said
}
