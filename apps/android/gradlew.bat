@echo off
setlocal
set "OPENIFE_JAVA=java.exe"
if defined JAVA_HOME set "OPENIFE_JAVA=%JAVA_HOME%\bin\java.exe"
"%OPENIFE_JAVA%" -classpath "%~dp0gradle\wrapper\gradle-wrapper.jar" org.gradle.wrapper.GradleWrapperMain %*
exit /b %ERRORLEVEL%
