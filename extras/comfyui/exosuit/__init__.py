"""ComfyUI asks opencode-exosuit before an order uses the graphics card.

On a small card the text model and the picture model do not fit at the same time. Before each order this file asks the
controller in OpenCode, which waits for the end of the answer, unloads the text model and says yes.
It does not matter who sent the order: a tool, a script or the browser.

It also remembers how you open ComfyUI, so that OpenCode can open it when a picture is needed. If you have chosen that in
OpenCode, your choice stays. A ComfyUI that was opened like this closes itself when memory gets short or OpenCode is closed.
One that you opened yourself is closed only when you choose that in the chat.

This file never breaks ComfyUI: if OpenCode is closed, or its controller does not answer, the order starts as always.
Everything stays on this PC. Remove it: delete this folder and restart ComfyUI.
"""
import asyncio
import http.client
import inspect
import json
import logging
import os
import sys
import _thread
import threading
import time
from pathlib import Path

NODE_CLASS_MAPPINGS = {}  # ComfyUI wants this name, we add no parts

VERSION = 1
HERE = Path(__file__).parent
CARD = "card.json"  # the controller writes its port and key into it, in the folder of opencode-exosuit
HOW = "comfyui.json"  # how ComfyUI is opened, in the same folder
STARTED = bool(os.environ.get("EXOSUIT_STARTED"))  # OpenCode opened this ComfyUI
BEAT = 3  # seconds between two signs of life
ALONE = 60  # seconds without OpenCode, then a ComfyUI that it opened is not needed any more
CONNECT = 0.5  # seconds. Windows needs 2 seconds to say that nobody listens
ANSWER = 5  # seconds for one answer
PATIENCE = int(os.environ.get("EXOSUIT_PATIENCE", 30))  # seconds without any answer, then the order starts anyway
AGAIN = 0.5  # seconds between two questions


def home():
    if os.environ.get("EXOSUIT_HOME"):
        return Path(os.environ["EXOSUIT_HOME"])
    try:
        return Path((HERE / "home.txt").read_text(encoding="utf-8").strip())  # only there if the folder is somewhere else
    except OSError:  # the same rule as in home.js
        now = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "opencode" / "exosuit"
        older = Path.home() / ".opencode-exosuit"
        return older if older.is_dir() and not now.is_dir() else now


def comfy():
    return sys.modules["server"].PromptServer.instance


def own_address():
    try:
        return f"http://127.0.0.1:{comfy().port}"
    except Exception:
        return None  # it is not ready yet


def ask(what, **more):
    """The answer of the controller, None if nobody listens. An error if it listens but does not answer."""
    try:
        card = json.loads((home() / CARD).read_text(encoding="utf-8"))
        if card.get("home") and Path(card["home"]).resolve() != home().resolve():
            return None  # the whole folder was copied, and this file belongs to the OpenCode of the first one
        line = http.client.HTTPConnection("127.0.0.1", int(card["port"]), timeout=CONNECT)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None  # OpenCode is closed
    try:
        try:
            line.connect()
        except OSError:
            return None
        line.sock.settimeout(ANSWER)
        line.request("POST", f"/card/{what}", json.dumps({"program": "comfyui", "address": own_address(), "version": VERSION, **more}), {"X-Exosuit": card["key"]})
        answer = line.getresponse()
        if answer.status != 200:
            return None  # another program has this port now
        return json.loads(answer.read())
    finally:
        line.close()


def tell(what, order):
    said = ask(what, order=order)
    return None if said is None else said.get("yours") is True


def chosen():
    """True if you have chosen in OpenCode how it is opened, and ComfyUI is still there. Then opening it in another way once changes nothing."""
    try:
        how = json.loads((home() / HOW).read_text(encoding="utf-8"))
        return bool(how.get("chosen")) and Path(how["folder"]).is_dir()
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return False


def remember_how():
    if STARTED or not home().is_dir() or chosen():
        return
    env = {name: value for name, value in os.environ.items() if name.startswith("XDG_")}  # OpenCode may have other values for these
    how = {"command": [sys.executable, *sys.orig_argv[1:]], "folder": os.getcwd(), "env": env, "nodes": str(HERE.parent)}
    try:
        (home() / HOW).write_text(json.dumps(how, indent=2), encoding="utf-8")
    except OSError as error:
        logging.warning(f"[exosuit] OpenCode will not be able to open ComfyUI: {error}")


WAITING = set()  # orders that wait for the graphics card


def part_of(node):
    """What a part of a workflow does: draws, saves, loads or something else."""
    if "sampling" in (getattr(node, "CATEGORY", "") or "") and "LATENT" in (getattr(node, "RETURN_TYPES", ()) or ()):
        return "draws"
    if getattr(node, "OUTPUT_NODE", False):
        return "saves"
    return "loads" if "loaders" in (getattr(node, "CATEGORY", "") or "") else "works"


def job():
    """The order that runs and how far it is. Only reads what ComfyUI writes down for its own page. False if there is none."""
    import nodes
    from comfy_execution import progress

    running, _ = comfy().prompt_queue.get_current_queue_volatile()
    if not running:
        return False
    _, order, _, extra = running[0][:4]
    now = {"id": order, "made": extra.get("create_time"), "page": "extra_pnginfo" in extra}  # only the page sends its drawing of the workflow
    if order in WAITING:
        return {**now, "word": "waits"}
    seen = progress.progress_registries.get(order)
    if not seen:
        return {**now, "word": "works"}
    does = {}
    for name in seen.dynprompt.all_node_ids():
        does[name] = part_of(nodes.NODE_CLASS_MAPPINGS.get(seen.dynprompt.get_node(name)["class_type"]))
    states = {name: dict(state) for name, state in list(seen.nodes.items())}
    over = [name for name, state in states.items() if state["state"].value == "finished"]
    draws = [name for name in does if does[name] == "draws"]
    now |= {"word": "works", "over": len(over), "parts": len(draws)}
    for name, state in states.items():
        if state["state"].value != "running":
            continue
        word, value, most = does.get(name, "works"), state["value"], state["max"]
        if word == "draws":
            now["part"] = len([d for d in draws if d in over]) + 1
            if not value:
                word = "loads"  # the model is loaded here, before the first step
        now["word"] = word
        if value and most > 1:
            now |= {"step": value, "steps": most}
        break
    return now


def leave(at_once=False):
    if not at_once and comfy().prompt_queue.get_tasks_remaining():
        return  # there is an order. An open page does not count, a workflow can have opened it
    logging.info("[exosuit] Closing.")
    _thread.interrupt_main()  # like ctrl+c
    time.sleep(10)
    os._exit(0)


def stay_in_touch():
    heard = time.monotonic()
    works = False
    while True:
        time.sleep(1 if works else BEAT)
        try:
            if not own_address():
                continue
            try:
                works = job()
            except Exception:  # another version of ComfyUI keeps it somewhere else. Then nobody sees how far it is, all the rest goes on
                works = False
            said = ask("here", started=STARTED, run=os.getpid(), job=works)
            if said is not None:
                heard = time.monotonic()
            close = (said or {}).get("close")
            if close in ("now", "asked"):  # you chose it in the chat, so it counts for every ComfyUI
                leave(close == "now")
            elif STARTED and (close or time.monotonic() - heard > ALONE):
                leave()
        except Exception:
            heard = time.monotonic()  # it listens, but is busy


async def wait_for_card(run):
    """Comes back when the order may start. True if the controller gave the card, so it wants to hear when the order is finished."""
    heard = time.monotonic()
    waits = False
    while not run.interrupted:  # ComfyUI's own stop sets this
        try:
            yours = await asyncio.to_thread(tell, "want", run.prompt_id)
            heard = time.monotonic()
            if yours is not False:  # yes, or nobody listens
                return bool(yours)
        except Exception:
            if time.monotonic() - heard > PATIENCE:
                logging.warning("[exosuit] The controller in OpenCode does not answer, so this order starts without it.")
                return True
        if not waits:
            waits = True
            WAITING.add(run.prompt_id)
            logging.info("[exosuit] Waiting until the text model has left the graphics card.")
        await asyncio.sleep(AGAIN)
    return waits


def connect():
    from execution import PromptExecutor

    turn, execute = getattr(PromptExecutor, "acquire_turn", None), getattr(PromptExecutor, "execute_async", None)
    if not (inspect.iscoroutinefunction(turn) and inspect.iscoroutinefunction(execute)):
        logging.warning("[exosuit] This ComfyUI works differently inside, so it does not wait for the text model. Is there a newer opencode-exosuit?")
        return

    told = set()  # orders the controller knows

    async def acquire_turn(self, run):
        # Called before each part of a workflow, but only the first time matters. The order is registered here already, so stopping it works.
        if not getattr(run, "exosuit_asked", False):
            run.exosuit_asked = True
            try:
                if await wait_for_card(run):
                    told.add(run.prompt_id)
            finally:
                WAITING.discard(run.prompt_id)
        await turn(self, run)

    async def execute_async(self, prompt, prompt_id, *more, **named):
        try:
            return await execute(self, prompt, prompt_id, *more, **named)
        finally:
            if prompt_id in told:
                told.discard(prompt_id)
                try:
                    await asyncio.to_thread(tell, "done", prompt_id)
                except Exception:
                    pass

    PromptExecutor.acquire_turn, PromptExecutor.execute_async = acquire_turn, execute_async


connect()
remember_how()
threading.Thread(target=stay_in_touch, daemon=True).start()
