// Lite build: replaces the generated o200k_base vocabulary literal (7.9 MB of
// Go source, about 6.8 MB in the binary) with a compressed copy that is
// decoded on first use. o200k_base.vocab.gz is generated from the pinned
// upstream o200k_base_vocab.go by lite/vocabgen; see scripts/lite.ts.

package codec

import (
	"bytes"
	"compress/gzip"
	_ "embed"
	"encoding/binary"
	"fmt"
	"io"
	"sync"
)

// Records of uvarint(token id), uvarint(len(bytes)), bytes, in id order.
//
//go:embed o200k_base.vocab.gz
var o200kBaseVocabGz []byte

var (
	o200kBaseVocab     vocab
	o200kBaseVocabOnce sync.Once
)

func o200kBaseVocabInit() {
	z, err := gzip.NewReader(bytes.NewReader(o200kBaseVocabGz))
	if err != nil {
		panic(fmt.Sprintf("lite tokenizer: o200k_base.vocab.gz: %v", err))
	}
	raw, err := io.ReadAll(z)
	if err != nil {
		panic(fmt.Sprintf("lite tokenizer: o200k_base.vocab.gz: %v", err))
	}
	all := string(raw)
	v := make(vocab, 200000)
	for i := 0; i < len(raw); {
		id, n := binary.Uvarint(raw[i:])
		if n <= 0 {
			panic("lite tokenizer: o200k_base.vocab.gz is corrupt")
		}
		i += n
		size, n := binary.Uvarint(raw[i:])
		if n <= 0 || uint64(len(raw)-i-n) < size {
			panic("lite tokenizer: o200k_base.vocab.gz is corrupt")
		}
		i += n
		v[all[i:i+int(size)]] = uint(id)
		i += int(size)
	}
	o200kBaseVocab = v
}
