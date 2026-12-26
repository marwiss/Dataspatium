# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""What every way in for an AI program keeps to with pictures and long runs (P-2861, P-2863): the same calls tried against the bridges'
/mcp and tools/dataspatium.py mcp (tools/check_bridge.py) and the extension (tools/build_extension.py). Not run by itself.

`way` has tool(name, arguments) -> the MCP result, start(name, arguments) -> a function that waits for it, picked() -> the command as
the app gets it, post(id, body) for the app's answer and state(id). A call there waits a few seconds, not fifty."""
import json

PNG = "iVBORw0KGgo" + "A" * 85


def text_of(result):
    return json.loads(result["content"][-1]["text"])


def check(way):
    # A picture comes as a picture, with the rest beside it as text and never its characters there.
    def picture(image):
        wait = way.start("list_datasets", {})
        way.post(way.picked()["id"], {"ok": True, "result": {"dataset": "Hus <b>", "image": image}})
        return wait()
    out = picture({"mime_type": "image/png", "base64": PNG, "width": 6, "height": 4})
    assert out["isError"] is False and [c["type"] for c in out["content"]] == ["image", "text"], out
    assert out["content"][0]["data"] == PNG and out["content"][0]["mimeType"] == "image/png", out
    assert text_of(out) == {"dataset": "Hus <b>", "image": {"mime_type": "image/png", "width": 6, "height": 4}}, out
    most = picture({"mime_type": "image/png", "base64": PNG + "A" * (1000000 - len(PNG)), "width": 1, "height": 1})
    assert most["isError"] is False and len(most["content"][0]["data"]) == 1000000, "the most that fits"
    # Too large, another kind, not what it says, and no base64: an error that says so, and no picture.
    for image, words in (({"mime_type": "image/png", "base64": PNG + "A" * (1000004 - len(PNG))}, "1000000"), ({"mime_type": "image/svg+xml", "base64": PNG}, "cannot be read"),
                         ({"mime_type": "image/jpeg", "base64": PNG}, "cannot be read"), ({"mime_type": "image/png", "base64": PNG[:-1] + "<"}, "cannot be read"), ({"mime_type": "image/png", "base64": PNG + "\n"}, "cannot be read")):
        out = picture(image)
        assert out["isError"] is True and [c["type"] for c in out["content"]] == ["text"] and words in text_of(out)["error"], (words, str(out)[:300])

    # A command that takes longer than a call waits gives the number of its run, and the answer later, as often as it is asked for.
    out = way.tool("run_plan", {"name": "a"})
    run = text_of(out)["run"]
    assert out["isError"] is False and text_of(out)["state"] == "queued" and "read_run" in text_of(out)["message"], out
    nxt = way.picked()
    assert nxt["id"] == run and nxt["args"] == {"name": "a"}, nxt
    assert text_of(way.tool("read_run", {"run": run}))["state"] == "running"
    wait = way.start("read_run", {"run": run})
    way.post(run, {"ok": True, "result": {"image": {"mime_type": "image/png", "base64": PNG}, "n": 1}})
    for out in (wait(), way.tool("read_run", {"run": run})):
        assert out["isError"] is False and out["content"][0]["type"] == "image" and text_of(out)["n"] == 1, out
    out = text_of(way.tool("stop_run", {"run": run}))
    assert out["state"] == "finished" and way.state(run) == "done", "what is done is not stopped"

    # Stopped before the app took it: it never gets there. Stopped while it runs: the app is told, and its last word is the answer.
    run = text_of(way.tool("run_plan", {"name": "b"}))["run"]
    assert text_of(way.tool("stop_run", {"run": run}))["state"] == "stopped" and way.state(run) == "cancelled"
    assert way.tool("read_run", {"run": run})["isError"] is True
    run = text_of(way.tool("run_plan", {"name": "c"}))["run"]
    assert way.picked()["id"] == run, "the stopped one is not in the queue"
    wait = way.start("stop_run", {"run": run})
    for _ in range(100):
        if way.state(run) == "cancelling":
            break
    assert way.state(run) == "cancelling"
    way.post(run, {"ok": False, "error": "Stopped. Done before that: 1. Rename"})
    out = text_of(wait())
    assert out == {"run": run, "state": "stopped", "message": "Stopped. Done before that: 1. Rename"}, out
    assert "Rename" in text_of(way.tool("read_run", {"run": run}))["error"]

    # A page that was closed or loaded anew asks for the next command without having answered: the run says that its answer is gone.
    run = text_of(way.tool("run_plan", {"name": "d"}))["run"]
    assert way.picked()["id"] == run
    wait = way.start("list_datasets", {})
    nxt = way.picked()
    assert nxt["id"] != run
    out = way.tool("read_run", {"run": run})
    assert out["isError"] is True and "Look at the data" in text_of(out)["error"], out
    way.post(nxt["id"], {"ok": True, "result": {}})
    wait()
    for wrong in ("", "c1", "c1-00000000", run + "x"):
        for name in ("read_run", "stop_run"):
            out = way.tool(name, {"run": wrong})
            assert out["isError"] is True and "no run" in text_of(out)["error"], (name, wrong, out)
    return run
