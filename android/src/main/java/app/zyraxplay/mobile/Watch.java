package app.zyraxplay.mobile;
import java.net.URI;
import java.util.*;
import org.json.JSONObject;

// A route is always relative to a configured service. Never send WebView URLs verbatim.
final class Watch {
 static final Map<String,String> sites=new LinkedHashMap<>();
 static {
  sites.put("netflix","https://www.netflix.com/browse");
  sites.put("youtube","https://www.youtube.com/");
  sites.put("twitch","https://www.twitch.tv/");
  sites.put("peelink","https://www.peelink2.com/inicio");
  sites.put("freedrama","https://freedrama.ai/");
  sites.put("pelisjuanita","https://pelisjuanita.com/inicio.php?redirect=%2Fmovies%2F");
  sites.put("prime","https://www.primevideo.com/");
  sites.put("disney","https://www.disneyplus.com/");
  sites.put("vimeo","https://vimeo.com/");
  sites.put("plex","https://watch.plex.tv/");
  sites.put("archive","https://archive.org/details/feature_films");
 }
 static final String[] ids=sites.keySet().toArray(new String[0]);
 static final String[] rules={
  "/watch/[0-9]{1,16}",
  "/watch[?]v=[a-zA-Z0-9_-]{11}",
  "/[a-zA-Z0-9_]{3,25}(/clip/[a-zA-Z0-9_-]+)?|/videos/[0-9]+",
  "/[0-9]{4}/[0-9]{2}/[a-zA-Z0-9_-]+[.]html|/(peliculas?|movies?|series?|episodios?|watch|ver|play|anime|videos?|detail|tv|reproductor)(/[a-zA-Z0-9._-]+)+/?",
  "/([a-z]{2}(-[a-zA-Z]{2})?/)?(show|watch|play|episode|series)/[a-zA-Z0-9_-]+(/[0-9]+)?/?",
  "/(movies?|peliculas?|series?|watch|ver|play|tv|episodios?|videos?)(/[a-zA-Z0-9._-]+)+/?",
  "/(region/[a-z]{2}/)?(detail|dp|watch|video)(/[a-zA-Z0-9._-]+)+/?",
  "/([a-zA-Z-]{2,5}/)?(browse/entity|play|video|movies|series)(/[a-zA-Z0-9._-]+)+/?",
  "/(video/)?[0-9]+",
  "/(watch/)?(movie|show|episode|video|tv)(/[a-zA-Z0-9._-]+)+/?",
  "/(details|embed)/[a-zA-Z0-9._-]+(/[a-zA-Z0-9._-]+)*"
 };
 static String route(String key,String url){
  try{
   URI u=URI.create(url),home=URI.create(sites.get(key));
   String h=u.getHost(),domain=home.getHost().replaceFirst("^www[.]","");
   if(!"https".equals(u.getScheme())||h==null||u.getUserInfo()!=null||u.getPort()!=-1||
      !(h.equals(domain)||h.endsWith("."+domain)))return null;
   String p=u.getRawPath(),q=u.getRawQuery();
   if(key.equals("youtube")){
    if(p.matches("/(shorts|live|embed)/[a-zA-Z0-9_-]{11}"))p="/watch?v="+p.substring(p.lastIndexOf('/')+1);
    else if(p.equals("/watch")&&q!=null)for(String arg:q.split("&"))if(arg.startsWith("v=")){p+="?"+arg;break;}
   }
   if(key.equals("twitch")&&p.matches("/(settings|login|logout|signup|wallet|subscriptions|directory|downloads|inventory|payments|search|profile|account|friends|messages|security|activate|dashboard|turbo|drops|privacy)"))return null;
   if(p.contains("..")||p.contains("/./")||p.length()>190||p.matches("(?i).*/(login|logout|signup|account|oauth|payment|password|profile|checkout|auth|billing|verify)(/.*)?"))return null;
   int i=Arrays.asList(ids).indexOf(key);
   if(i>=0&&p.matches(rules[i]))return p;
   if((key.equals("peelink")||key.equals("pelisjuanita"))&&p.matches("/(play|movie|serie|ver|watch|video|pelicula|reproductor|episode|detail)[.]php")&&q!=null){
    StringJoiner allowed=new StringJoiner("&");
    for(String arg:q.split("&"))if(arg.matches("(id|movie_id|serie_id|episode|season|temporada|episodio|v)=[0-9]{1,15}"))allowed.add(arg);
    if(allowed.length()>0&&allowed.length()<100)return p+"?"+allowed;
   }
  }catch(Exception ignored){}
  return null;
 }
 static String url(String key,String path){
  if(!sites.containsKey(key)||path==null)return null;
  if(path.isEmpty())return sites.get(key);
  URI base=URI.create(sites.get(key));
  String u="https://"+base.getHost()+path;
  return path.startsWith("/")&&path.equals(route(key,u))?u:null;
 }
 // Existing Node hubs expose a shared playback clock with an 80-character title.
 // Pack longer ASCII paths in pairs, and reject overlong values instead of truncating.
 static String title(String key,String path){
  if(url(key,path)==null)return null;
  String prefix="ZP3"+(char)('A'+Arrays.asList(ids).indexOf(key));
  if(path.length()<=75)return prefix+":"+path;
  if(path.length()>150)return null;
  StringBuilder out=new StringBuilder(prefix+"~");
  for(int i=0;i<path.length();i+=2)out.append((char)(0x4000+128*path.charAt(i)+(i+1<path.length()?path.charAt(i+1):0)));
  return out.toString();
 }
 static String[] read(JSONObject a){
  if(a==null)return null;
  String kind=a.optString("kind"),t=a.optString("title");
  if(kind.equals("webview"))return new String[]{a.optString("service"),a.optString("path")};
  if(kind.equals("youtube"))return new String[]{"youtube","/watch?v="+a.optString("videoId")};
  if(kind.equals("twitch"))return new String[]{"twitch","/"+a.optString("channel")};
  if(!kind.equals("netflix"))return null;
  if(!t.startsWith("ZP3")){String p=route("netflix",t);return new String[]{"netflix",p==null?"":p};}
  if(t.length()<5||t.length()>80)return null;
  int i=t.charAt(3)-'A';if(i<0||i>=ids.length)return null;
  String path=t.substring(5);
  if(t.charAt(4)=='~'){
   StringBuilder b=new StringBuilder();
   for(char ch:path.toCharArray()){
    int n=ch-0x4000;if(n<0||n>16383)return null;
    b.append((char)(n/128));if(n%128!=0)b.append((char)(n%128));
   }
   path=b.toString();
  }
  if(!t.equals(title(ids[i],path)))return null;
  return new String[]{ids[i],path};
 }
}
