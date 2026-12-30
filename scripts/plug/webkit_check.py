"""Ubuntu WebKitGTK layout check in an ephemeral, off-screen window."""
import gi, json, os, subprocess, time, sys
from pathlib import Path
os.environ['WEBKIT_DISABLE_COMPOSITING_MODE']='1'
os.environ['WEBKIT_DISABLE_DMABUF_RENDERER']='1'
gi.require_version('WebKit2','4.1')
gi.require_version('Gtk','3.0')
from gi.repository import Gtk, WebKit2, GLib


def run():
    agents=sys.argv[1:]==['--agents']
    secret=json.loads(Path('.tbc-media/plug/config.json').read_text())['password']
    window=Gtk.OffscreenWindow()
    window.set_default_size(390,844)
    view=WebKit2.WebView.new_with_context(WebKit2.WebContext.new_ephemeral())
    view.get_settings().set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.NEVER)
    window.add(view)
    window.show_all()
    result=[]
    origin='http://127.0.0.1:14785'

    def auth(_,request):
        if request.get_host()!='127.0.0.1' or request.get_port()!=14785 or request.is_retry():
            request.cancel()
        else:
            request.authenticate(WebKit2.Credential.new('tbc',secret,WebKit2.CredentialPersistence.FOR_SESSION))
        return True

    def finish(widget,task):
        result.append(widget.evaluate_javascript_finish(task).to_boolean())
        Gtk.main_quit()

    def loaded(widget,event):
        if event==WebKit2.LoadEvent.FINISHED:
            if agents:
                widget.evaluate_javascript("""innerWidth===390 && document.documentElement.scrollWidth<=390
                    && document.querySelectorAll('article').length===32
                    && !document.querySelector('form')""",-1,None,None,None,finish)
                return
            widget.evaluate_javascript("""innerWidth===390 && document.documentElement.scrollWidth<=390
                && document.querySelectorAll('figure').length>0
                && Array.from(document.querySelectorAll('figure')).every(f=>
                   f.querySelector('figcaption a') && f.scrollWidth<=f.clientWidth+1)""",
                -1,None,None,None,finish)

    view.connect('authenticate',auth)
    view.connect('load-changed',loaded)
    view.load_uri(origin+('/agents' if agents else '/library'))
    GLib.timeout_add_seconds(20,Gtk.main_quit)
    Gtk.main()
    window.destroy()
    assert result==[True]
    print('OK WebKitGTK 390')


if __name__=='__main__':
    with subprocess.Popen(['node','scripts/social/control-center.mjs'],env=dict(os.environ,TBC_PORT='14785')) as server:
        try:
            time.sleep(0.7)
            assert server.poll() is None
            run()
        finally:
            server.terminate()
