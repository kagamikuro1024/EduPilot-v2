package ingest

import (
	"slices"
	"strconv"
	"strings"
)

// Chỉ đọc cấu trúc và vị trí từ json_content. Chữ vẫn lấy nguyên từ md_content.
type pageRef struct {
	Ref string `json:"$ref"`
}

type pagePosition struct {
	Number int `json:"page_no"`
}

type pageNode struct {
	Self     string         `json:"self_ref"`
	Layer    string         `json:"content_layer"`
	Children []pageRef      `json:"children"`
	Captions []pageRef      `json:"captions"`
	Prov     []pagePosition `json:"prov"`
	visited  bool
}

type pdfLayout struct {
	Pages    map[int]pagePosition `json:"pages"`
	Body     pageNode             `json:"body"`
	Groups   []pageNode           `json:"groups"`
	Texts    []pageNode           `json:"texts"`
	Pictures []pageNode           `json:"pictures"`
	Tables   []pageNode           `json:"tables"`
	Pairs    []pageNode           `json:"key_value_items"`
	Forms    []pageNode           `json:"form_items"`
	Regions  []pageNode           `json:"field_regions"`
	Fields   []pageNode           `json:"field_items"`
}

// Docling-core 2.99 common._iterate_items: một dấu khi prov[0] tăng, kể cả
// nhảy qua nhiều trang trắng. Không suy đoán nếu cây và Markdown không khớp.
func (d *pdfLayout) physicalPages(intervals int) []int {
	if d == nil || len(d.Pages) <= intervals {
		return nil
	}
	for i := 1; i <= len(d.Pages); i++ {
		if d.Pages[i].Number != i {
			return nil
		}
	}
	items := map[string][]pageNode{
		"#/groups": d.Groups, "#/texts": d.Texts, "#/pictures": d.Pictures, "#/tables": d.Tables,
		"#/key_value_items": d.Pairs, "#/form_items": d.Forms, "#/field_regions": d.Regions, "#/field_items": d.Fields,
	}
	pages := make([]int, 0, intervals)
	last := 0
	stack := [][]pageRef{d.Body.Children}
	for len(stack) > 0 {
		top := len(stack) - 1
		if len(stack[top]) == 0 {
			stack = stack[:top]
			continue
		}
		ref := stack[top][0].Ref
		stack[top] = stack[top][1:]
		sep := strings.LastIndexByte(ref, '/')
		if sep < 0 {
			return nil
		}
		kind := ref[:sep]
		index, err := strconv.Atoi(ref[sep+1:])
		list := items[kind]
		if err != nil || index < 0 || index >= len(list) {
			return nil
		}
		n := &list[index]
		if n.visited || n.Self != "" && n.Self != ref {
			return nil
		}
		n.visited = true
		if kind != "#/groups" && (n.Layer == "" || n.Layer == "body") && len(n.Prov) > 0 {
			page := n.Prov[0].Number
			if page <= 0 || page < last || page > len(d.Pages) {
				return nil
			}
			if page > last {
				pages = append(pages, page)
				last = page
			}
		}
		children := n.Children
		if kind == "#/pictures" { // Docling chỉ duyệt chú thích trong các con của ảnh.
			children = slices.DeleteFunc(children, func(child pageRef) bool { return !slices.Contains(n.Captions, child) })
		}
		if len(children) > 0 {
			stack = append(stack, children)
		}
	}
	if len(pages) != intervals {
		return nil
	}
	return pages
}
