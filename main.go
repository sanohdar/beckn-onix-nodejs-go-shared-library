package main

// #include <stdlib.h>
import "C"
import (
	"context"
	"encoding/json"
	"errors"
	"github.com/beckn-one/beckn-onix/pkg/model"
	decrypter "github.com/beckn-one/beckn-onix/pkg/plugin/implementation/decrypter"
	encrypter "github.com/beckn-one/beckn-onix/pkg/plugin/implementation/encrypter"
	registry "github.com/beckn-one/beckn-onix/pkg/plugin/implementation/registry"
	signer "github.com/beckn-one/beckn-onix/pkg/plugin/implementation/signer"
	signvalidator "github.com/beckn-one/beckn-onix/pkg/plugin/implementation/signvalidator"
	"net/url"
	"time"
	"unsafe"
)

type request struct {
	Country, City, Domain, Type                      string
	Action                                           string
	CallerID, CallerKey, Seed, Capture               string
	Body                                             []byte
	Header, Private, Public, Data, Dir, URL, ID, Key string
	Created, Expires, Timeout, Deadline              int64
}

func reply(v any) *C.char {
	b, e := json.Marshal(v)
	if e != nil {
		return C.CString(`{"kind":"internal"}`)
	}
	return C.CString(string(b))
}
func invoke(input *C.char, op func(context.Context, request) (any, error)) (out *C.char) {
	defer func() {
		if recover() != nil {
			out = C.CString(`{"kind":"internal"}`)
		}
	}()
	var q request
	if json.Unmarshal([]byte(C.GoString(input)), &q) != nil {
		return C.CString(`{"kind":"bad"}`)
	}
	ctx := context.Background()
	v, e := op(ctx, q)
	if e == nil {
		return reply(map[string]any{"value": v})
	}
	var schema *model.SchemaValidationErr
	var bad *model.BadReqErr
	kind, msg := "plugin", e.Error()
	switch {
	case errors.As(e, &schema):
		kind, msg = "schema", schema.BecknError().Message
	case errors.As(e, &bad):
		kind, msg = "bad", bad.BecknError().Message
	}
	return reply(map[string]string{"kind": kind, "message": msg})
}

//export Release
func Release(p *C.char) { C.free(unsafe.Pointer(p)) }

//export Sign
func Sign(input *C.char) *C.char {
	return invoke(input, func(ctx context.Context, q request) (any, error) {

		p, closeFn, err := signer.New(ctx, &signer.Config{})
		if err != nil {
			return nil, err
		}
		if closeFn != nil {
			defer closeFn()
		}
		return p.Sign(ctx, q.Body, q.Private, q.Created, q.Expires)
	})
}

//export SignValidator
func SignValidator(input *C.char) *C.char {
	return invoke(input, func(ctx context.Context, q request) (any, error) {

		p, closeFn, err := signvalidator.New(ctx, &signvalidator.Config{})
		if err != nil {
			return nil, err
		}
		if closeFn != nil {
			defer closeFn()
		}
		return nil, p.Validate(ctx, q.Body, q.Header, q.Public)
	})
}

//export WarmSchemas
func WarmSchemas(input *C.char) *C.char {
	return invoke(input, func(ctx context.Context, q request) (any, error) {
		_, err := loadValidator(ctx, q.Dir)
		return nil, err
	})
}

//export SchemaValidator
func SchemaValidator(input *C.char) *C.char {
	return invoke(input, func(ctx context.Context, q request) (any, error) {
		path, err := actionPath(q.Action)
		if err != nil {
			return nil, err
		}
		p, err := loadValidator(ctx, q.Dir)
		if err != nil {
			return nil, err
		}
		return nil, p.Validate(ctx, &url.URL{Path: path}, q.Body)
	})
}

//export Registry
func Registry(input *C.char) *C.char {
	return invoke(input, func(ctx context.Context, q request) (any, error) {
		if q.Timeout < 1 || q.Timeout > 30000 {
			q.Timeout = 3000
		}
		deadline := time.Now().Add(time.Duration(q.Timeout) * time.Millisecond)
		if q.Deadline > 0 && time.UnixMilli(q.Deadline).Before(deadline) {
			deadline = time.UnixMilli(q.Deadline)
		}
		if !deadline.After(time.Now()) {
			return nil, context.DeadlineExceeded
		}
		ctx, cancel := context.WithDeadline(ctx, deadline)
		defer cancel()
		p, closeFn, err := registry.New(ctx, &registry.Config{URL: q.URL, RetryMax: 1, RetryWaitMin: 50 * time.Millisecond, RetryWaitMax: 100 * time.Millisecond})
		if err != nil {
			return nil, err
		}
		if closeFn != nil {
			defer closeFn()
		}
		if q.Seed != "" {
			p.Authenticate(q.CallerID, q.CallerKey, q.Seed, q.Capture, q.Country, q.City)
		}
		return p.Lookup(ctx, &model.Subscription{Subscriber: model.Subscriber{SubscriberID: q.ID, Domain: q.Domain, Type: q.Type}, KeyID: q.Key})
	})
}

//export Encrypt
func Encrypt(input *C.char) *C.char {
	return invoke(input, func(ctx context.Context, q request) (any, error) {

		p, closeFn, err := encrypter.New(ctx)
		if err != nil {
			return nil, err
		}
		if closeFn != nil {
			defer closeFn()
		}
		return p.Encrypt(ctx, q.Data, q.Private, q.Public)
	})
}

//export Decrypt
func Decrypt(input *C.char) *C.char {
	return invoke(input, func(ctx context.Context, q request) (any, error) {

		p, closeFn, err := decrypter.New(ctx)
		if err != nil {
			return nil, err
		}
		if closeFn != nil {
			defer closeFn()
		}
		return p.Decrypt(ctx, q.Data, q.Private, q.Public)
	})
}
func main() {}
