package main

import (
	"context"
	"fmt"
	"github.com/beckn-one/beckn-onix/pkg/plugin/implementation/schemavalidator"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

type validator interface {
	Validate(context.Context, *url.URL, []byte) error
}

var validators = struct {
	sync.RWMutex
	roots map[string]validator
}{roots: make(map[string]validator)}

// Only server-configured roots are accepted. Publish a complete immutable map.
// Restarting the process is the schema release boundary.
func loadValidator(ctx context.Context, dir string) (validator, error) {
	if !filepath.IsAbs(dir) {
		return nil, fmt.Errorf("absolute schema root required")
	}
	dir = filepath.Clean(dir)
	validators.RLock()
	v := validators.roots[dir]
	validators.RUnlock()
	if v != nil {
		return v, nil
	}
	validators.Lock()
	defer validators.Unlock()
	if old := validators.roots[dir]; old != nil {
		return old, nil
	}
	seen := map[string]bool{}
	err := filepath.WalkDir(dir, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || filepath.Ext(path) != ".json" {
			return nil
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		parts := strings.Split(rel, string(os.PathSeparator))
		if len(parts) != 3 {
			return fmt.Errorf("invalid schema path %s", rel)
		}
		for i := range parts {
			parts[i] = strings.TrimSpace(parts[i])
		}
		key := strings.Join(parts, "_")
		if seen[key] {
			return fmt.Errorf("duplicate schema key %s", key)
		}
		seen[key] = true
		return nil
	})
	if err != nil {
		return nil, err
	}
	if len(seen) == 0 {
		return nil, fmt.Errorf("empty schema root")
	}
	p, _, err := schemavalidator.New(ctx, &schemavalidator.Config{SchemaDir: dir})
	if err != nil {
		return nil, err
	}
	validators.roots[dir] = p
	return p, nil
}

func actionPath(action string) (string, error) {
	if action == "" || strings.Trim(action, "abcdefghijklmnopqrstuvwxyz0123456789_") != "" {
		return "", fmt.Errorf("invalid schema action")
	}
	return "/" + action, nil
}
