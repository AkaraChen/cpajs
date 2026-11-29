// Lite build: only the o200k_base vocabulary is compiled in. The other
// encodings are answered with o200k_base, so callers that upstream maps to
// cl100k_base (gpt-4, gpt-3.5 and unknown Codex model names) count with
// o200k_base. scripts/lite.ts removes cl100k_base.go, p50k_base.go,
// p50k_edit.go, r50k_base.go and their *_vocab.go files.

package codec

// NewCl100kBase returns the o200k_base codec in the lite build.
func NewCl100kBase() *Codec { return NewO200kBase() }

// NewP50kBase returns the o200k_base codec in the lite build.
func NewP50kBase() *Codec { return NewO200kBase() }

// NewP50kEdit returns the o200k_base codec in the lite build.
func NewP50kEdit() *Codec { return NewO200kBase() }

// NewR50kBase returns the o200k_base codec in the lite build.
func NewR50kBase() *Codec { return NewO200kBase() }
