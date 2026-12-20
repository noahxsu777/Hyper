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
 // Pelis Juanita uses both nested PHP pages and pretty links. Keep only
 // selectors that identify a public film, show or episode.
 static String juanita(String p,String q,String hash){
  if(p.isEmpty())p="/";
  if(p.contains("..")||p.contains("//")||p.contains("/./")||p.length()>190||
      p.matches("(?i).*/(admin|api|auth|login|logout|signup|register|registro|perfil|account|cuenta|oauth|password|reset|verify|payment|billing|checkout|token|session|usuario|delete|remove|borrar|eliminar|editar|favoritos|download|descargar)([./_-].*)?"))return null;
  if(hash!=null&&hash.matches("!/?[a-zA-Z0-9._/-]+|/?[a-zA-Z0-9._/-]+")&&p.matches("/(|movies/|series/|index[.]php|inicio[.]php)")){
   String inner=hash.replaceFirst("^!/?|^/","");
   if(inner.matches("(movies?|series?|watch|ver|peliculas?|episodios?|play)/[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)*"))return p+"#"+hash;
  }
  if(q!=null&&p.matches("/(inicio|index)[.]php")){
   for(String part:q.split("&"))if(part.startsWith("redirect=")){
    try{
     String relative=java.net.URLDecoder.decode(part.substring(9),"UTF-8");
     if(!relative.startsWith("/")||relative.startsWith("//"))return null;
     URI dest=URI.create(relative);
     if(dest.getRawPath().matches("/(inicio|index)[.]php"))return null;
     return juanita(dest.getRawPath(),dest.getRawQuery(),null);
    }catch(Exception e){return null;}
   }
  }
  String content="(?:movies?|series?|shows?|ver|watch|videos?|play|player|peliculas?|episodios?|episodes?|tv|temporadas?|capitulos?|detalles?|details?|reproductor|ficha|film|contenido|single|peli|cine|anime)";
  boolean tree=p.matches("(?i)/(?:[a-z]{2}/)?"+content+"(?:/[a-zA-Z0-9._-]+)*/?");
  boolean script=p.matches("(?i)/(?:[a-z]{2}/)?(?:movies/|series/)?(?:index|inicio|"+content+")[.]php");
  if(!(tree||script||p.equals("/")||p.matches("/[0-9]{4}/[0-9]{2}/[A-Za-z0-9_-]+[.]html")))return null;
  StringJoiner fields=new StringJoiner("&");
  if(q!=null)for(String arg:q.split("&")){
   if(arg.matches("(?i)(?:id|movie_?id|id_?movie|id_?pelicula|pelicula_?id|serie_?id|series_?id|id_?serie|tv_?id|tmdb_?id|tmdb|imdb|post_?id|video_?id|temporada|episodio|capitulo|episode|episode_?id|season|s|e|ep|p|v|t|year|server|servidor|opcion|option|audio|lang|idioma|tipo|type|movie|serie|pelicula|slug|title|titulo|ver|video|play|watch)=[a-zA-Z0-9_-]{1,100}"))
    fields.add(arg);
  }
  if(fields.length()>0&&p.length()+fields.length()<190)return p+"?"+fields;
  if(script||p.equals("/")||p.matches("(?i)/(?:[a-z]{2}/)?"+content+"/?")||p.endsWith(".php"))return null;
  return p;
 }
 static String route(String key,String url){
  try{
   URI u=URI.create(url),home=URI.create(sites.get(key));
   String h=u.getHost(),domain=home.getHost().replaceFirst("^www[.]","");
   if(!"https".equals(u.getScheme())||h==null||u.getUserInfo()!=null||u.getPort()!=-1||
      !(h.equals(domain)||h.endsWith("."+domain)))return null;
   String p=u.getRawPath(),q=u.getRawQuery();
   if(key.equals("pelisjuanita"))return juanita(p,q,u.getRawFragment());
   if(key.equals("youtube")){
    if(p.matches("/(shorts|live|embed)/[a-zA-Z0-9_-]{11}"))p="/watch?v="+p.substring(p.lastIndexOf('/')+1);
    else if(p.equals("/watch")&&q!=null)for(String arg:q.split("&"))if(arg.startsWith("v=")){p+="?"+arg;break;}
   }
   if(key.equals("twitch")&&p.matches("/(settings|login|logout|signup|wallet|subscriptions|directory|downloads|inventory|payments|search|profile|account|friends|messages|security|activate|dashboard|turbo|drops|privacy)"))return null;
   if(p.contains("..")||p.contains("/./")||p.length()>190||p.matches("(?i).*/(login|logout|signup|account|oauth|payment|password|profile|checkout|auth|billing|verify)(/.*)?"))return null;
   int i=Arrays.asList(ids).indexOf(key);
   if(i>=0&&p.matches(rules[i]))return p;
   if(key.equals("peelink")&&p.matches("/(play|movie|serie|ver|watch|video|pelicula|reproductor|episode|detail)[.]php")&&q!=null){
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
 // Keep the route and the view together for late joiners on older hubs.
 static String withView(String key,String path,int value){
  if(value<0||value>=1<<28||url(key,path)==null||path.length()>150)return null;
  StringBuilder t=new StringBuilder("Z4");
  t.append((char)('A'+Arrays.asList(ids).indexOf(key)));
  t.append((char)(0x4000+(value>>>14))).append((char)(0x4000+(value&16383)));
  for(int i=0;i<path.length();i+=2)t.append((char)(0x4000+128*path.charAt(i)+(i+1<path.length()?path.charAt(i+1):0)));
  return t.toString();
 }
 static int viewport(JSONObject a){
  if(a==null)return -1;
  String t=a.optString("title");
  int value=a.optInt("viewport",-1);
  if(t.startsWith("Z4")&&t.length()>=5){
   int hi=t.charAt(3)-0x4000,lo=t.charAt(4)-0x4000;
   if(hi<0||hi>=16384||lo<0||lo>=16384)return -1;
   value=hi*16384+lo;
  }
  return value>=0&&value<(1<<28)?value:-1;
 }
 static String[] read(JSONObject a){
  if(a==null)return null;
  String kind=a.optString("kind"),t=a.optString("title");
  if(kind.equals("webview"))return new String[]{a.optString("service"),a.optString("path")};
  if(kind.equals("youtube"))return new String[]{"youtube","/watch?v="+a.optString("videoId")};
  if(kind.equals("twitch"))return new String[]{"twitch","/"+a.optString("channel")};
  if(!kind.equals("netflix"))return null;
  if(t.startsWith("Z4")){
   if(t.length()<5||t.length()>80||viewport(a)<0)return null;
   int index=t.charAt(2)-'A';
   if(index<0||index>=ids.length)return null;
   StringBuilder path=new StringBuilder();
   for(int j=5;j<t.length();j++){
    int n=t.charAt(j)-0x4000;if(n<0||n>16383)return null;
    path.append((char)(n/128));if(n%128!=0)path.append((char)(n%128));
   }
   String key=ids[index],raw=path.toString();
   if(!t.equals(withView(key,raw,viewport(a))))return null;
   return new String[]{key,raw};
  }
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
