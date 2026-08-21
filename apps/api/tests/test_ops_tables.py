from app.services.ops_tables import chunk_text


def test_chunk_text_splits_paragraphs():
    text = "第一段内容足够长。\n\n第二段也要留下来。"
    parts = chunk_text(text, size=20)
    assert len(parts) >= 2
    assert "第一段" in parts[0]
