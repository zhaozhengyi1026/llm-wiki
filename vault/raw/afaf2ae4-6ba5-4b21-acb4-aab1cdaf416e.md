# Ollama · Troubleshooting

原文摘录 · [归档原件](../../starter/originals/doc-ollama-0631977b3a29.mdx) · [原始出处](https://github.com/ollama/ollama/blob/5823000cfc7ce4f4d30b291503eeedd0441a9510/docs/troubleshooting.mdx)

Sometimes Ollama may not perform as expected. One of the best ways to figure out what happened is to take a look at the logs. Find the logs on **Mac** by running the command:

When you run Ollama on **Windows**, there are a few different locations. You can view them in the explorer window by hitting `+R` and type in:

- `explorer %LOCALAPPDATA%\Ollama` to view logs. The most recent server logs will be in `server.log` and older logs will be in `server-#.log` - `explorer %LOCALAPPDATA%\Programs\Ollama` to browse the binaries (The installer adds this to your user PATH) - `explorer %HOMEPATH%\.ollama` to browse where models and configuration is stored - `explorer %TEMP%` where temporary executable files are stored in one or more `ollama*` directories

To enable additional debug logging to help troubleshoot problems, first **Quit the running app from the tray menu** then in a powershell terminal
