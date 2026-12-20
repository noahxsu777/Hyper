package app.zyraxplay.mobile;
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
   a.connect();assert get(aa,"welcome").getString("role").equals("owner");
   b.connect();assert get(bb,"welcome").getString("role").equals("guest");
   while(get(aa,"presence").getJSONArray("viewers").length()!=2){}
   b.send("type","chat","text","ok");while(!get(aa,"chat").getJSONObject("message").optString("text").equals("ok")){}
   a.send("type","app","action","open","app","netflix");
   assert get(bb,"activity").getJSONObject("activity").getString("kind").equals("netflix");
   String url="https://www.netflix.com/watch/12345678";
   a.send("type","app","action","title","title",url);
   assert get(bb,"activity").getJSONObject("activity").getString("title").equals(url);
   a.send("type","app","action","sync","playing",true,"position",27.2);
   assert get(bb,"activity").getJSONObject("activity").getBoolean("playing");
   a.send("type","app","action","sync","playing",false,"position",33.7);
   JSONObject state=get(bb,"activity").getJSONObject("activity");
   assert !state.getBoolean("playing")&&state.getDouble("position")==33.7;
   b.close(false);b.connect();assert get(bb,"welcome").getJSONObject("activity").getDouble("position")==33.7;
   a.send("type","app","action","open","app","youtube","video","abcdefghijkl".substring(0,11));
   assert get(bb,"activity").getJSONObject("activity").getString("videoId").equals("abcdefghijk");
   a.send("type","app","action","pause");assert !get(bb,"activity").getJSONObject("activity").getBoolean("playing");
   a.send("type","app","action","open","app","twitch","channel","testchannel");
   assert get(bb,"activity").getJSONObject("activity").getString("channel").equals("testchannel");
   System.out.println("PASS Node+RoomWire: join, roles, chat, Netflix URL/play/pause/seek, reconnect, YouTube pause, Twitch channel");
  }finally{a.close(true);b.close(true);RoomWire.http.dispatcher().executorService().shutdownNow();RoomWire.http.connectionPool().evictAll();}
 }
}
