-keep class com.getcapacitor.** { *; }
-keep class com.dodoxo.cinevault.** { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}
-keepattributes *Annotation*
