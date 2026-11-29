// Command vocabgen turns tiktoken-go/tokenizer's generated o200k_base_vocab.go
// into the compressed vocabulary the lite build embeds.
//
//	go run . <module>/codec/o200k_base_vocab.go <out>.vocab.gz
//
// It parses the Go source (the vocabulary is a map literal of string keys and
// integer ids), so it needs nothing but the pinned module's file. The output
// is deterministic: records sorted by id, gzip with no name or timestamp.
package main

import (
	"bufio"
	"compress/gzip"
	"encoding/binary"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"sort"
	"strconv"
)

type entry struct {
	key string
	id  uint64
}

func main() {
	if len(os.Args) != 3 {
		fmt.Fprintln(os.Stderr, "usage: vocabgen <o200k_base_vocab.go> <out.vocab.gz>")
		os.Exit(2)
	}
	entries, err := parse(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, "vocabgen:", err)
		os.Exit(1)
	}
	if err := write(os.Args[2], entries); err != nil {
		fmt.Fprintln(os.Stderr, "vocabgen:", err)
		os.Exit(1)
	}
	fmt.Printf("vocabgen: %d entries, ids 0..%d\n", len(entries), entries[len(entries)-1].id)
}

func parse(path string) ([]entry, error) {
	file, err := parser.ParseFile(token.NewFileSet(), path, nil, parser.SkipObjectResolution)
	if err != nil {
		return nil, err
	}
	var lit *ast.CompositeLit
	ast.Inspect(file, func(n ast.Node) bool {
		if c, ok := n.(*ast.CompositeLit); ok && lit == nil {
			if ident, ok := c.Type.(*ast.Ident); ok && ident.Name == "vocab" {
				lit = c
				return false
			}
		}
		return true
	})
	if lit == nil {
		return nil, fmt.Errorf("%s: no vocab{...} literal found", path)
	}
	entries := make([]entry, 0, len(lit.Elts))
	seenKey := make(map[string]bool, len(lit.Elts))
	seenID := make(map[uint64]bool, len(lit.Elts))
	for _, elt := range lit.Elts {
		kv, ok := elt.(*ast.KeyValueExpr)
		if !ok {
			return nil, fmt.Errorf("unexpected element %T", elt)
		}
		k, ok1 := kv.Key.(*ast.BasicLit)
		v, ok2 := kv.Value.(*ast.BasicLit)
		if !ok1 || !ok2 || k.Kind != token.STRING || v.Kind != token.INT {
			return nil, fmt.Errorf("unexpected entry %T: %T", kv.Key, kv.Value)
		}
		key, err := strconv.Unquote(k.Value)
		if err != nil {
			return nil, err
		}
		id, err := strconv.ParseUint(v.Value, 0, 64)
		if err != nil {
			return nil, err
		}
		if seenKey[key] || seenID[id] {
			return nil, fmt.Errorf("duplicate entry %q = %d", key, id)
		}
		seenKey[key], seenID[id] = true, true
		entries = append(entries, entry{key, id})
	}
	if len(entries) == 0 {
		return nil, fmt.Errorf("%s: empty vocabulary", path)
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].id < entries[j].id })
	return entries, nil
}

func write(path string, entries []entry) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	buf := bufio.NewWriter(f)
	z, err := gzip.NewWriterLevel(buf, gzip.BestCompression)
	if err != nil {
		return err
	}
	var scratch [binary.MaxVarintLen64]byte
	for _, e := range entries {
		z.Write(scratch[:binary.PutUvarint(scratch[:], e.id)])
		z.Write(scratch[:binary.PutUvarint(scratch[:], uint64(len(e.key)))])
		z.Write([]byte(e.key))
	}
	if err := z.Close(); err != nil {
		return err
	}
	if err := buf.Flush(); err != nil {
		return err
	}
	return f.Close()
}
