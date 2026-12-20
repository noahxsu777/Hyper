package app.zyraxplay.mobile;
import java.util.*;
import org.json.*;
import java.util.concurrent.*;
public class Check {
 static final String H="http://127.0.0.1:3144";
 static JSONObject get(BlockingQueue<JSONObject> q,String t)throws Exception{
  for(int i=0;i<30;i++){JSONObject e=q.poll(4,TimeUnit.SECONDS);if(e==null)throw new AssertionError("timeout "+t);
   if(e.optString("type").equals(t))return e;}
  throw new AssertionError();
 }
 public static void main(String[] arg)throws Exception{
  BlockingQueue<JSONObject> aa=new LinkedBlockingQueue<>(),bb=new LinkedBlockingQueue<>();
  RoomWire.rooms(H,true,aa::add);String k=aa.take().getString("code");
  RoomWire a=new RoomWire(H,k,"Test A","test-a",aa::add);
  RoomWire b=new RoomWire(H,k,"Test B","test-b",bb::add);
  try{
   a.connect();JSONObject welcome=get(aa,"welcome");assert welcome.getString("role").equals("owner");
   b.connect();JSONObject guest=get(bb,"welcome");assert guest.getString("role").equals("guest");
   while(get(aa,"presence").getJSONArray("viewers").length()!=2){}
   String[] paths={"/watch/12345678","/watch?v=abcdefghijk","/videos/123456","/2026/12/ver-pelicula.html","/es/show/king-of-the-deserted-island-2-c0c675cf/12","/movies/test","/detail/abc123","/browse/entity/abc-123","/987654","/watch/movie/example","/details/film"};

   assert Watch.route("freedrama","https://freedrama.ai/login?token=h")==null;
   assert Watch.route("youtube","https://www.youtube.com/watch?v=abcdefghijk&token=private").equals(paths[1]);
   assert Watch.route("netflix","https://www.netflix.com.evil.com/watch/1234")==null;
   assert Watch.url("freedrama","//host.example")==null;
   assert Watch.url("peelink","/movie/../login")==null;
   String longer="/es/show/"+String.join("",Collections.nCopies(10,"title-demo-"))+"ab012345/4";
   assert Watch.read(RoomWire.data("kind","netflix","title",Watch.title("freedrama",longer)))[1].equals(longer);
   for(int i=0;i<paths.length;i++){
    String key=Watch.ids[i],path=paths[i];
    assert Watch.url(key,path)!=null:key;
    assert a.select(key,"",0,false,i==0);
    receive(bb,key,"",false,0);
    assert a.select(key,path,14.5,true,false);
    receive(bb,key,path,true,14.5);
    assert a.select(key,path,32.5,false,false);
    receive(bb,key,path,false,32.5);
    assert b.select(key,path,99,true,false);
    if(!b.nativeWatch)assert b.send("type","sync");
    else {get(bb,"app-denied");assert b.send("type","sync");}
    JSONObject current=get(bb,"welcome").getJSONObject("activity");
    assert !current.getBoolean("playing")&&current.getDouble("position")==32.5;
    assert Arrays.equals(Watch.read(current),new String[]{key,path});
    int view=(1<<28)-1-i;
    assert a.scroll(key,path,view);
    JSONObject sc=get(bb,"activity").getJSONObject("activity");
    assert Watch.viewport(sc)==view:sc;
    assert Arrays.equals(Watch.read(sc),new String[]{key,path}):sc;
    assert !sc.getBoolean("playing")&&sc.getDouble("position")==32.5;
    assert !b.scroll(key,path,-1);
    if(b.nativeWatch){assert b.scroll(key,path,0);get(bb,"app-denied");}
    if(i==4){
      b.close(false);b.connect();
      JSONObject state=get(bb,"welcome").getJSONObject("activity");
      assert Watch.viewport(state)==view;assert state.getDouble("position")==32.5&&Watch.read(state)[1].equals(path);
      String newer=path+"3";
      assert a.select(key,newer,0,true,false);receive(bb,key,newer,true,0);
    }
    System.out.println("PASS "+key+" nativeWatch="+a.nativeWatch);
   }
   String pj="https://pelisjuanita.com";
   for(String path:new String[]{"/movies/ver.php?id=485&lang=es","/movies/?id=5001","/movies/series/test-3?season=1&episode=9","/movies/#/ver/123","/pelicula/persiguiendo-a-michael","/movies/movie.php?movie_id=431","/movies/123?server=3"}){
    assert path.equals(Watch.route("pelisjuanita",pj+path)):path;
    assert Watch.url("pelisjuanita",path).equals(pj+path):path;
    assert a.select("pelisjuanita",path,0,false,false);
    receive(bb,"pelisjuanita",path,false,0);
    assert a.updateTime("pelisjuanita",path,15,true);
    receive(bb,"pelisjuanita",path,true,15);
    assert a.updateTime("pelisjuanita",path,15.2,false);
    receive(bb,"pelisjuanita",path,false,15.2);
   }
   assert "/movies/?id=123".equals(Watch.route("pelisjuanita",pj+"/inicio.php?redirect=%2Fmovies%2F%3Fid%3D123%26token%3Dprivate"));
   assert "/movies/ver.php?id=8".equals(Watch.route("pelisjuanita",pj+"/movies/ver.php?id=8&email=a@b&session=pass"));
   for(String bad:new String[]{"/movies/login.php?id=1","/movies/../admin","/movies/?token=private","/inicio.php?redirect=https://evil.com/","/movies/#/login/77","/movies/","/movies/perfil/88","/movies/?email=private"}){
    assert Watch.route("pelisjuanita",pj+bad)==null:bad;
   }
   System.out.println("PASS Juanita route, event, position and privacy tests");
   if(arg.length>0){
    aa.clear();bb.clear();
    BlockingQueue<JSONObject> replies=new LinkedBlockingQueue<>();
    String url="https://pelisjuanita.com/movies/test";
    b.screen(guest.getString("token"),url,false,replies::add);
    assert replies.poll(5,TimeUnit.SECONDS).has("error");
    a.screen(welcome.getString("token"),url,false,replies::add);
    JSONObject reply=replies.poll(6,TimeUnit.SECONDS);
    assert reply.has("ok"):reply;
    JSONObject lead=get(aa,"session").getJSONObject("session"),other=get(bb,"session").getJSONObject("session");
    assert lead.getString("sessionId").equals(other.getString("sessionId"));
    assert RoomWire.safeScreen(other.getString("embedUrl"))&&!other.toString().contains("mock-secret");
    assert RoomWire.safeScreen("https://test.hyperbeam.com");
    assert !RoomWire.safeScreen("https://test.hyperbeam.com.evil.org/session");
    b.close(false);b.connect();
    assert get(bb,"welcome").getJSONObject("session").getString("sessionId").equals("id35");
    a.screen(welcome.getString("token"),null,false,replies::add);
    assert replies.poll(6,TimeUnit.SECONDS).has("ok");
    assert get(bb,"session").isNull("session");
    System.out.println("PASS shared screen owner, guest, join, stop");
   }
  }finally{a.close(true);b.close(true);RoomWire.http.dispatcher().executorService().shutdownNow();RoomWire.http.connectionPool().evictAll();}
 }
 static JSONObject receive(BlockingQueue<JSONObject> q,String key,String path,boolean playing,double time)throws Exception{
   for(int n=0;n<6;n++){
     JSONObject a=get(q,"activity").getJSONObject("activity");
     if(Arrays.equals(Watch.read(a),new String[]{key,path})&&a.getBoolean("playing")==playing&&Math.abs(a.getDouble("position")-time)<0.6)return a;
   }
   throw new AssertionError(key);
 }
}
