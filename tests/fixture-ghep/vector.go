package main

import (
	"encoding/json"
	"fmt"
	"os"

	"github.com/edupilot/backend-go/internal/llm/fake"
)

func main() {
	if len(os.Args) != 3 {
		panic("cần hai câu tổng hợp")
	}
	for ord, query := range []string{os.Args[1], os.Args[1] + "\n" + os.Args[2]} {
		vector, err := json.Marshal(fake.Vector(query, 1536))
		if err != nil {
			panic(err)
		}
		fmt.Printf(`INSERT INTO content_chunks(document_id,course_ids,audience,ord,page_no,text,embedding)
SELECT pg_temp.qid(p,30),ARRAY[pg_temp.qid(p,10)],'ALL',%d,1,
 'Cây nhị phân tìm kiếm đặt khóa nhỏ hơn bên trái, lớn hơn bên phải. Ví dụ khóa 8: khóa 4 bên trái, khóa 12 bên phải.', '%s'::vector
FROM generate_series(0,2) p;
`, ord, vector)
	}
	fmt.Println("COMMIT;")
}
