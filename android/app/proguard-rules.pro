# Keep the JavaScript bridge methods callable from the web page
-keepclassmembers class com.smartspend.app.MainActivity$WebBridge {
    @android.webkit.JavascriptInterface <methods>;
}
