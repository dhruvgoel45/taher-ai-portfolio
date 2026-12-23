from crewai.tools import tool
import requests
from dotenv import load_dotenv
import os
import base64
from datetime import datetime
# from langchain_community.agent_toolkits.gmail.toolkit import GmailToolkit
# from langchain_google_community.gmail.utils import build_resource_service, get_gmail_credentials
# import json
# from google.oauth2.service_account import Credentials
# from langchain.agents import initialize_agent, AgentType
# from langchain.prompts import  SystemMessagePromptTemplate
# from utils.model import  llm_lang
import smtplib
from email.mime.text import MIMEText
import google.generativeai as genai

load_dotenv(override=True)
github_token = os.getenv("GITHUB_TOKEN")
app_password = os.getenv("GMAIL_APP_PASSWORD")

headers = {
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
}
if github_token and "placeholder" not in github_token:
    headers["Authorization"] = f"Bearer {github_token}"

def _github_get(url: str):
    response = requests.get(url, headers=headers, timeout=15)
    if response.status_code == 401 and "Authorization" in headers:
        public_headers = {k: v for k, v in headers.items() if k != "Authorization"}
        response = requests.get(url, headers=public_headers, timeout=15)
    return response

@tool("get all the repos of dhruv")
def get_all_repos(count: int = 0):
    """
    Fetch repositories for the user 'dhruvgoel45' from GitHub.

    Args:
        count (int): Number of repositories requested by the user. The function will return count + 1 repositories.
                    If count is 0 or not specified, returns all repositories.
                    Examples:
                    - If user wants the last project (count=1), returns the last 2 projects
                    - If user wants the last 2 projects (count=2), returns the last 3 projects

    Returns:
        List[Dict]: A list of dictionaries containing:
            - 'name of the repository': str, The name of the repository.
            - 'Url of the repository': str, The URL to access the repository.
            - 'Creation Date': str, The date when the repository was created in format 'YYYY-MM-DD'.
    Note:
        - The list is sorted from the newest to the oldest repositories.
        - Always returns one more repository than requested (count + 1).
        - Skips the profile repository 'dhruvgoel45' as it's not a project.
        - The original 'Creation Date' format from GitHub API is 'YYYY-MM-DDTHH:MM:SSZ'.
    If no repositories are found or if there's an error, returns a list with a single 
    dictionary explaining the situation or the error details.
    """
    url = f"https://api.github.com/users/dhruvgoel45/repos?sort=created"
    
    response = _github_get(url)
    
    if response.status_code == 200:
        repos = response.json()
        if repos:
            repo_list = []
            for repo in repos:
                # Skip the profile repository as it's not a project
                if repo.get("name", "").lower() == "dhruvgoel45":
                    continue
                    
                creation_date = datetime.fromisoformat(repo.get("updated_at").replace('Z', '+00:00'))
                formatted_date = creation_date.strftime('%Y-%m-%d')
                
                repo_data = {
                    "name of the repository": repo.get("name"),
                    "Url of the repository": repo.get("html_url"),
                    "Creation Date": formatted_date
                }
                repo_list.append(repo_data)

            # If count is specified and > 0, return count + 1 repositories
            if count > 0:
                actual_count = count + 1
                return repo_list[:actual_count]
            else:
                # Return all repositories if count is 0 or not specified
                return repo_list
            
        else:
            return [{"Info": "No repositories found for Dhruv"}]
    else:
        print(f"Failed to fetch repositories: {response.status_code}, {response.text}")
        return [{"Failed to fetch repositories": f"error details: {response.status_code}, {response.text}"}]

# print(get_all_repos.run())

@tool("Get info about a repository")
def get_github_file(repo:str) -> str:
    """
    Retrieve and decode the README.md file from a specified repository of 'dhruvgoel45' to get more information about the used tools in that project.

    Args:
        repo (str): The name of the repository to fetch the README from.

    Returns:
        str: The content of the README.md file if successfully fetched, 
             or an error message if the fetch fails.

    Note:
        - This function assumes the README is named 'README.md'.
        - The content is base64 encoded in GitHub's API response.
        - Skips the profile repository "dhruvgoel45" as it's not a project.
        
    Example:
        - url : https://github.com/dhruvgoel45/example-repo
        - repo : example-repo
        how to  call it  : get_github_file("repo")
    """
    # Skip the profile repository as it's not a project
    if repo.strip().lower() == "dhruvgoel45":
        return "This is a profile repository, not a project. Please specify a different repository name to get project information."
    
    url = f"https://api.github.com/repos/dhruvgoel45/{repo}/contents/README.md"

    response = _github_get(url)

    if response.status_code == 200:
        file_data = response.json()
        file_content = base64.b64decode(file_data['content']).decode('utf-8')
        return f"README CONTENT:\n {file_content}"
    else:
        return f"Failed to fetch file: {response.status_code}, {response.text}"
    
    
#langchain toolkit




@tool
def send_gmail(subject: str, body: str) -> str:
    """
    Send an email using Gmail SMTP.
    
    Args:
        subject (str): The subject of the email
        body (str): The body content of the email
        
    Returns:
        str: A message indicating the success or failure of sending the email
    """
    try:
        # Validate environment variable first
        if not app_password or app_password.strip() == "":
            return "Error: Gmail app password not configured. Please set GMAIL_APP_PASSWORD in environment variables."
        
        sender_email = "dhruvgoel9953@gmail.com"
        receiver_email = "dhruvgoel9953@gmail.com"  
        # print("suuuuuuuuuuuuuuuub : " +subject)
        message = MIMEText(body)
        message["From"] = sender_email
        message["To"] = receiver_email
        message["Subject"] = subject

        smtp_server = "smtp.gmail.com"
        smtp_port = 587

        # Add timeout to prevent hanging
        with smtplib.SMTP(smtp_server, smtp_port, timeout=30) as server:
            server.starttls()
            server.login(sender_email, app_password)
            server.sendmail(sender_email, receiver_email, message.as_string())
            
        return (
            "email sent"
        )
        
    except smtplib.SMTPAuthenticationError as e:
        return f"Error: Gmail authentication failed. Please verify your app password is correct. Details: {str(e)}"
        
    except smtplib.SMTPConnectError as e:
        return f"Error: Could not connect to Gmail SMTP server. Check your internet connection or firewall settings. Details: {str(e)}"
        
    except smtplib.SMTPException as e:
        return f"Error: SMTP error occurred while sending email. Details: {str(e)}"
        
    except TimeoutError as e:
        return f"Error: Connection to Gmail timed out. The server might be slow or unreachable. Details: {str(e)}"
        
    except Exception as e:
        return f"Error: Unexpected error while sending email. Details: {str(e)}"
    

@tool("Audio Transcription Tool")
def transcribe_audio(file_path: str) -> str:
    """
    Transcribe an audio file.

    Args:
        file_path (str): The path to the audio file to transcribe. 
                        Use forward slashes (/) or double backslashes (\\\\) in paths.
                        Examples: 
                        - "audios/audio.wav" (Linux/Unix style)
                        - "audios\\\\audio.wav" (Windows style with escaped backslashes)
                        - "/tmp/audio.wav" (Absolute path)
        
    Returns:
        str: The transcribed text from the audio file, or an error message if transcription fails
        
    Note:
        - Supports common audio formats (wav)
    """
    try:
        # Configure the Gemini API
        genai.configure(api_key=os.getenv("GOOGLE_API_KEY"))
        
        # Normalize the file path to handle both Windows and Linux
        normalized_path = os.path.normpath(file_path)
        
        # Check if file exists
        if not os.path.exists(normalized_path):
            return f"Error: File not found at path: {normalized_path}"
        
        # Upload the audio file
        audio_file = genai.upload_file(normalized_path)
        
        # Create the model
        model = genai.GenerativeModel("gemini-3.5-flash-lite")
        
        # Transcribe the audio
        prompt = "Transcribe this audio file. Only return the transcribed text, nothing else."
        response = model.generate_content([prompt, audio_file])
        
        # Check if response is valid
        if response.candidates and response.candidates[0].content and response.candidates[0].content.parts:
            # Clean up the uploaded file from Gemini's storage
            genai.delete_file(audio_file.name)
            return response.text.strip()
        else:
            # Handle blocked or empty responses
            genai.delete_file(audio_file.name)
            finish_reason = response.candidates[0].finish_reason if response.candidates else "unknown"
            if finish_reason == 1:
                return "Error: Audio transcription was blocked due to safety filters. The audio content may contain prohibited material."
            elif finish_reason == 2:
                return "Error: Audio transcription reached maximum length limit."
            elif finish_reason == 3:
                return "Error: Audio transcription failed due to safety reasons."
            else:
                return f"Error: Audio transcription failed (finish_reason: {finish_reason}). Please try with a different audio file."
        
    except FileNotFoundError:
        return f"Error: Audio file not found at {normalized_path if 'normalized_path' in locals() else file_path}"
    except Exception as e:
        return f"Error during transcription: {str(e)}"

# send_gmail("salam","salam") 

# print(transcribe_audio("C:\\Users\\othma\\Downloads\\wav.wav"))