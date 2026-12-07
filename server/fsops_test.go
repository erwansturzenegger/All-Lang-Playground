package main

import (
	"archive/tar"
	"compress/gzip"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
)

func TestNaturalLess(t *testing.T) {
	names := []string{"#10", "#2", "template", "#1", "#24", "#3", "File10.txt", "file2.txt", "a", "B", "x01", "x1"}
	sort.SliceStable(names, func(i, j int) bool { return naturalLess(names[i], names[j]) })
	want := []string{"#1", "#2", "#3", "#10", "#24", "a", "B", "file2.txt", "File10.txt", "template", "x01", "x1"}
	if !reflect.DeepEqual(names, want) {
		t.Errorf("got %v\nwant %v", names, want)
	}
}

func fsMux(a *App) *http.ServeMux {
	mux := http.NewServeMux()
	registerFS(mux, a)
	return mux
}

func TestFSListNaturalOrder(t *testing.T) {
	a := testApp(t)
	for _, d := range []string{"#1", "#10", "#2", "template"} {
		os.MkdirAll(filepath.Join(a.Cfg.Workspace, "aoc", d), 0o755)
	}
	touch(t, a, "aoc/wrapper.js", "")
	touch(t, a, "aoc/generate.js", "")
	rec := do(fsMux(a), "GET", "/_/api/fs/list?path=aoc", "")
	var got []fsEntry
	json.Unmarshal(rec.Body.Bytes(), &got)
	var names []string
	for _, e := range got {
		names = append(names, e.Name)
	}
	if want := []string{"#1", "#2", "#10", "template", "generate.js", "wrapper.js"}; !reflect.DeepEqual(names, want) {
		t.Errorf("got %v", names)
	}
}

func TestFSStat(t *testing.T) {
	a := testApp(t)
	touch(t, a, "d/f.txt", "abc")
	rec := do(fsMux(a), "POST", "/_/api/fs/stat", `{"paths":["d","d/f.txt","missing","../x"]}`)
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	var got []statEntry
	json.Unmarshal(rec.Body.Bytes(), &got)
	if len(got) != 4 || !got[0].Exists || !got[0].Dir || !got[1].Exists || got[1].Size != 3 || got[1].Mtime == 0 || got[2].Exists || got[3].Exists {
		t.Errorf("%+v", got)
	}
}

func TestFSCopy(t *testing.T) {
	a := testApp(t)
	mux := fsMux(a)
	touch(t, a, "src/a.txt", "A")
	touch(t, a, "src/sub/b.txt", "B")
	if rec := do(mux, "POST", "/_/api/fs/copy", `{"from":"src","to":"dst"}`); rec.Code != 204 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if b, _ := os.ReadFile(filepath.Join(a.Cfg.Workspace, "dst/sub/b.txt")); string(b) != "B" {
		t.Errorf("copy content %q", b)
	}
	if rec := do(mux, "POST", "/_/api/fs/copy", `{"from":"src/a.txt","to":"dst/a.txt"}`); rec.Code != 409 {
		t.Errorf("existing destination: %d", rec.Code)
	}
	if rec := do(mux, "POST", "/_/api/fs/copy", `{"from":"src","to":"src/inner"}`); rec.Code != 400 {
		t.Errorf("copy into itself: %d", rec.Code)
	}
	if rec := do(mux, "POST", "/_/api/fs/copy", `{"from":"src","to":"../out"}`); rec.Code != 400 {
		t.Errorf("escape: %d", rec.Code)
	}
}

func TestFSDownloadMany(t *testing.T) {
	a := testApp(t)
	touch(t, a, "one.txt", "1")
	touch(t, a, "d/two.txt", "2")
	rec := do(fsMux(a), "GET", "/_/api/fs/download?path=one.txt&path=d", "")
	if rec.Code != 200 || !strings.Contains(rec.Header().Get("Content-Disposition"), "selection.tar.gz") {
		t.Fatalf("%d %v", rec.Code, rec.Header())
	}
	gz, err := gzip.NewReader(rec.Body)
	if err != nil {
		t.Fatal(err)
	}
	tr := tar.NewReader(gz)
	var names []string
	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		names = append(names, h.Name)
	}
	if want := []string{"one.txt", "d/", "d/two.txt"}; !reflect.DeepEqual(names, want) {
		t.Errorf("got %v", names)
	}
}

func TestPlanFormat(t *testing.T) {
	a := testApp(t)
	touch(t, a, "p/A.java", "")
	touch(t, a, "p/sub/B.java", "")
	touch(t, a, "p/node_modules/C.java", "")
	touch(t, a, "p/notes.txt", "")
	touch(t, a, "p/x.cs", "")
	files, err := a.formatFiles([]string{"p", "p/A.java"})
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(files)
	if want := []string{"p/A.java", "p/notes.txt", "p/sub/B.java", "p/x.cs"}; !reflect.DeepEqual(files, want) {
		t.Fatalf("files %v", files)
	}
	_, unsup, failed := a.planFormat(files)
	if len(failed) != 1 || failed[0].Lang != "java" || len(failed[0].Files) != 2 {
		t.Errorf("java not installed: %+v", failed)
	}
	if want := []string{".cs", ".txt"}; !reflect.DeepEqual(unsup, want) {
		t.Errorf("unsupported %v", unsup)
	}
	rt := a.runtime()
	rt.mu.Lock()
	rt.images[lvKey("java", "21")] = 1
	rt.mu.Unlock()
	groups, _, failed := a.planFormat(files)
	if len(failed) != 0 || len(groups) != 1 || groups[0].version != "21" || len(groups[0].files) != 2 {
		t.Fatalf("groups %+v failed %+v", groups, failed)
	}
	if got := formatCommand(groups[0].cmd, []string{"p/A.java", "my dir/B.java"}); got != "jfmt p/A.java 'my dir/B.java'" {
		t.Errorf("command %q", got)
	}
}
